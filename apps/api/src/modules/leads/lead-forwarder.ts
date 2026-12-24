import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, sign } from '../tracker-sync/tracker-signature';

const INTAKE_PATH = '/api/website-inquiries/intake';
const RETRY_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 10_000;
const BATCH = 50;

/** `Brochure requested for <property>.` — see BROCHURE_MESSAGE_PREFIX in leads.service.ts. */
const BROCHURE_MESSAGE = /^Brochure requested for (.+)\.$/;

const withUnits = { unitAttributions: { include: { property: { select: { slug: true, name: true } } } } } as const;
type LeadWithUnits = Prisma.WebsiteLeadGetPayload<{ include: typeof withUnits }>;
type PropertyRef = { slug: string; name: string };

/**
 * Sends each lead on to Prime Tracker, where sales works them.
 *
 * The lead is already saved here when this runs, and `trackerSentAt` is set only
 * once the tracker says it has it. So a tracker that is down or mid-deploy costs a
 * delay, never a lead: the timer picks up whatever is still waiting, including a
 * lead an admin has just moved out of the spam filter. Sending one twice is
 * harmless, because the tracker keys them on the lead's id.
 *
 * A timer for the reason lead-retention.ts gives: the API is one pm2 process.
 */
@Injectable()
export class LeadForwarder implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('LeadForwarder');
  private readonly target: { url: string; secret: string } | null;
  private timers: NodeJS.Timeout[] = [];
  private running: Promise<number> | null = null;
  private again = false;

  constructor(
    private prisma: PrismaService,
    config: ConfigService,
  ) {
    this.target = forwardTarget(config.get('TRACKER_API_URL'), config.get('TRACKER_SYNC_SECRET'));
  }

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    if (!this.target) {
      this.logger.warn('TRACKER_API_URL and TRACKER_SYNC_SECRET are not both set — leads are not sent to Prime Tracker.');
      return;
    }
    const run = () =>
      void this.sendWaiting().catch((err) => this.logger.error(`Lead delivery failed: ${err instanceof Error ? err.message : err}`));
    this.timers.push(setTimeout(run, 30_000).unref(), setInterval(run, RETRY_MS).unref());
  }

  onApplicationShutdown() {
    this.timers.forEach(clearTimeout);
  }

  /**
   * Sends every lead still waiting, oldest first, and returns how many arrived.
   * One run at a time: a lead saved during a run gets another straight after it.
   */
  sendWaiting(): Promise<number> {
    if (!this.target) return Promise.resolve(0);
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let sent = 0;
      do {
        this.again = false;
        sent += await this.sendAll();
      } while (this.again);
      return sent;
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async sendAll(): Promise<number> {
    let sent = 0;
    // Refused ones wait for the next run, so they never stand in front of the rest.
    const refused: string[] = [];
    for (;;) {
      const leads = await this.prisma.websiteLead.findMany({
        where: { spam: false, trackerSentAt: null, id: { notIn: refused } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
        include: withUnits,
      });
      for (const lead of leads) {
        const status = await this.post(await this.payload(lead));
        if (status === 200) {
          // updateMany: an admin may have deleted the lead while it was on its way.
          await this.prisma.websiteLead.updateMany({ where: { id: lead.id }, data: { trackerSentAt: new Date() } });
          sent += 1;
          continue;
        }
        // The lead id only: logs outlive leads (security audit L6).
        this.logger.error(`Lead ${lead.id} did not reach Prime Tracker (${status}). It stays queued.`);
        // 400 and 409 are about this one lead. Anything else would fail the next one too.
        if (status !== 400 && status !== 409) return sent;
        refused.push(lead.id);
      }
      if (leads.length < BATCH) return sent;
    }
  }

  /** The HTTP status, or why there was none. */
  private async post(payload: object): Promise<number | string> {
    const { url, secret } = this.target!;
    const body = JSON.stringify(payload);
    const timestamp = String(Date.now());
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: sign(secret, timestamp, new URL(url).pathname, body),
        },
        body,
        // Signed for this address only; a redirect would take a visitor's details elsewhere.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await res.body?.cancel();
      return res.status;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }

  private async payload(lead: LeadWithUnits) {
    const context = (lead.context && typeof lead.context === 'object' && !Array.isArray(lead.context) ? lead.context : {}) as Record<string, unknown>;
    const unit = lead.unitAttributions[0];
    const brochureFor = lead.message?.match(BROCHURE_MESSAGE)?.[1];
    const property = unit?.property ?? (await this.propertyFrom(brochureFor ?? context.desiredProperty, context.sourcePath));
    // Said by the property itself once it is known.
    const { sourcePath: _path, desiredProperty, ...details } = context;
    if (!property && desiredProperty) details.desiredProperty = desiredProperty;

    return {
      externalId: lead.id,
      form: brochureFor ? 'brochure' : lead.source,
      name: lead.name,
      email: lead.email,
      phone: lead.phone ?? undefined,
      message: brochureFor ? undefined : (lead.message ?? undefined),
      propertySlug: property?.slug,
      propertyName: property?.name,
      unitLabel: unit?.unitLabel,
      buildingLabel: unit?.buildingLabel ?? undefined,
      details: Object.keys(details).length ? details : undefined,
      submittedAt: lead.createdAt.toISOString(),
    };
  }

  /** By the name a form carried, or the property page the visitor came from. */
  private async propertyFrom(name: unknown, sourcePath: unknown): Promise<PropertyRef | null> {
    const slug = typeof sourcePath === 'string' ? sourcePath.match(/^\/properties\/([^/?#]+)/)?.[1] : undefined;
    const or = [...(typeof name === 'string' && name ? [{ name }] : []), ...(slug ? [{ slug }] : [])];
    if (!or.length) return null;
    return this.prisma.property.findFirst({ where: { OR: or }, select: { slug: true, name: true } });
  }
}

/** Where leads go, or null when that is not set up. Plain http only on this machine. */
export function forwardTarget(origin: unknown, secret: unknown): { url: string; secret: string } | null {
  if (typeof origin !== 'string' || typeof secret !== 'string' || secret.length < 32) return null;
  try {
    const url = new URL(INTAKE_PATH, origin);
    const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    return url.protocol === 'https:' || local ? { url: url.href, secret } : null;
  } catch {
    return null;
  }
}

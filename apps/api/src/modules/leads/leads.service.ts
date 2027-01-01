import { BadRequestException, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BrochureRequestDto, CreateLeadDto, ListLeadsQueryDto, SpamSignalsDto } from './dto/lead.dto';
import { MailService } from '../mail/mail.service';
import { EnquiryProperty, enquiryAbout } from './enquiry-about';
import { enquiryEmail, staffEnquiryEmail } from './enquiry-email';
import { LeadForwarder } from './lead-forwarder';
import { fetchPublicPdf } from './safe-fetch';

// How a brochure request reads in the leads list — also how one is recognised when
// counting recent requests to the same address, and when sending it to the tracker.
export const BROCHURE_MESSAGE_PREFIX = 'Brochure requested for';
export const BROCHURE_EMAILS_PER_ADDRESS_PER_DAY = 3;
/**
 * Brochure emails the whole site sends in 24 hours, from every address and IP.
 * The per-address and per-IP limits each stop one sender or one target; this
 * stops many of them together from spending the SES sending reputation. Real
 * traffic is a few a day. Override with BROCHURE_DAILY_CAP.
 */
export const DEFAULT_BROCHURE_DAILY_CAP = 200;
/**
 * Confirmation emails one address gets in 24 hours. The form is public and will
 * mail whatever address is typed into it, so without this it could be used to
 * flood a stranger. The enquiry is always saved and the team always told.
 */
export const CONFIRMATIONS_PER_ADDRESS_PER_DAY = 3;
const BROCHURE_MAX_BYTES = 8 * 1024 * 1024;

/** Where staff notifications go unless LEADS_NOTIFY_TO says otherwise. */
export const DEFAULT_LEADS_NOTIFY_TO = 'sales@theprimedeveloper.com';

/** Shown in the customer's email when the site's own contact details are missing. */
const DEFAULT_PHONE = '+1 (469) 353-0643';

const PROPERTY_FOR_EMAIL = { slug: true, name: true, address: true, image: true, detail: true, published: true } as const;

/**
 * Faster than this from the form appearing to it being sent is a script. Kept
 * low on purpose: autofill and a quick Send can come in under two seconds, and
 * a person caught here is only filtered, not lost — but it still costs them a
 * reply until someone looks under "Show filtered".
 */
export const MIN_FILL_MS = 1000;

export const LEADS_PAGE_DEFAULT = 100;

/** Which bot tell a submission shows, or null for none. See SpamSignalsDto. */
export function spamSignal(dto: SpamSignalsDto): string | null {
  if (typeof dto.honeypot === 'string' && dto.honeypot.trim()) return 'honeypot filled';
  if (typeof dto.fillMs === 'number' && dto.fillMs < MIN_FILL_MS) return `sent ${dto.fillMs}ms after the form opened`;
  return null;
}

/**
 * A lead as the public endpoint returns it: without the spam flag, so the
 * answer to a filtered submission is indistinguishable from a real one, and
 * without our own bookkeeping.
 */
const publicLead = <T extends { spam?: boolean; spamReason?: string | null; trackerSentAt?: Date | null }>(lead: T) => {
  const { spam: _spam, spamReason: _spamReason, trackerSentAt: _trackerSentAt, ...rest } = lead;
  return rest;
};

/** What happened to the brochure email, for the staff notification. */
export type BrochureOutcome = { sent: true; attached: boolean } | { sent: false; reason: string };

/** `Label: value`, or nothing at all for an empty value. */
const field = (label: string, value: unknown): string[] => {
  const text = value == null ? '' : String(value).trim();
  return text ? [`${label}: ${text}`] : [];
};

const contextOf = (context: unknown): Record<string, unknown> =>
  context && typeof context === 'object' && !Array.isArray(context) ? (context as Record<string, unknown>) : {};

const FORM_NAMES: Record<string, string> = {
  contact: 'Contact page',
  interiors: 'Interiors page',
  franchise: 'Franchise page',
  collab: 'Collaborations page',
  invest: 'CAP/Invest page',
};

/** Plain names for what the forms send; anything else is shown under its own name. */
const CONTEXT_LABELS: Record<string, string> = { sourcePath: 'Sent from page', interiorOptions: 'Interior options' };

// A visitor-typed name goes into the subject; SES encodes it, but a line
// break still has no business in a header.
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

/**
 * The response body, or null once it passes `max` bytes — checked as it streams,
 * so an oversized flyer is abandoned at the limit instead of downloaded in full
 * and only then measured.
 */
/** `value` trimmed, if it is an absolute https URL with a host; otherwise null. */
function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname ? text : null;
  } catch {
    return null;
  }
}

/**
 * The property's brochure link, or null when it has none.
 *
 * A brochure is a document the client already produces; the CMS holds a link to
 * it in a couple of places depending on how the property was set up. Checked in
 * order of how deliberate each one is: the overview flyer is the field that means
 * "this property's brochure", where a resource link merely happens to be a PDF.
 *
 * Only an absolute https URL counts. Anything else — on 15 Nov 2026 Centro Plaza
 * and POW Lewisville carried the placeholder `#` — used to reach `fetch()`, which
 * threw, and the visitor got no email at all. Now an unusable link is skipped, so
 * a later valid one can still be used, and with none the visitor gets the
 * thank-you email without an attachment.
 */
export function brochureUrlFor(detail: unknown): string | null {
  const d = (detail ?? {}) as Record<string, any>;
  const overview = httpsUrl(d.overview?.flyer);
  if (overview) return overview;

  const links: Array<{ url?: unknown; label?: unknown }> = Array.isArray(d.resourceLinks) ? d.resourceLinks : [];
  const usable = links
    .map((l) => ({ url: httpsUrl(l?.url), label: String(l?.label ?? '') }))
    .filter((l): l is { url: string; label: string } => l.url !== null);

  const named = usable.find((l) => /brochure|flyer/i.test(l.label));
  if (named) return named.url;

  return usable.find((l) => /\.pdf(\?|$)/i.test(l.url))?.url ?? null;
}

// Lives with the fetch that uses it; re-exported so existing callers and tests keep their import.
export { readCapped } from './safe-fetch';

@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);

  private readonly notifyTo: string[];
  private readonly adminUrl: string | null;
  /** The live site, or null on a local copy, whose links nobody else can open. */
  private readonly siteUrl: string | null;
  private readonly brochureDailyCap: number;

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    config: ConfigService,
    private forwarder?: LeadForwarder,
  ) {
    // Comma-separated, so a second inbox is a config change rather than a deploy.
    this.notifyTo = String(config.get('LEADS_NOTIFY_TO') || DEFAULT_LEADS_NOTIFY_TO)
      .split(',')
      .map((address) => address.trim())
      .filter(Boolean);
    // Only a real https site gets a link: the local default is localhost,
    // which would be a dead link in anyone's inbox.
    // Prime Tracker's, where leads are answered, once TRACKER_URL is set.
    const base = (key: string) => String(config.get(key) ?? '').replace(/\/+$/, '');
    const links = [`${base('TRACKER_URL')}/website/leads`, `${base('FRONTEND_URL')}/admin/leads`];
    this.adminUrl = links.find((link) => /^https:\/\//.test(link)) ?? null;
    this.siteUrl = /^https:\/\//.test(base('FRONTEND_URL')) ? base('FRONTEND_URL') : null;
    // A value that is not a positive whole number keeps the default rather than
    // switching the ceiling off.
    const cap = Number(config.get('BROCHURE_DAILY_CAP'));
    this.brochureDailyCap = Number.isInteger(cap) && cap > 0 ? cap : DEFAULT_BROCHURE_DAILY_CAP;
  }

  /**
   * Records the request as a lead, then emails the property's brochure to
   * whoever asked for it.
   *
   * The lead is written first and on its own. The email is the part that can
   * fail for reasons outside this system — an unverified SES identity, a
   * flyer URL that 404s, a mailbox that bounces — and none of those are a
   * reason to lose the enquiry. So a failed send is logged and reported back
   * as `emailed: false`, and the visitor is told plainly rather than shown a
   * success they did not get.
   */
  async requestBrochure(dto: BrochureRequestDto) {
    const property = await this.prisma.property.findUnique({
      where: { id: dto.propertyId },
      select: { id: true, ...PROPERTY_FOR_EMAIL },
    });
    // An unpublished property answers exactly like a missing one: the endpoint must
    // not confirm a draft exists, let alone mail out its brochure.
    if (!property || !property.published) throw new NotFoundException(`No property with id "${dto.propertyId}"`);

    // Filtered, not dropped: kept for "Show filtered", with no brochure and no
    // staff email, and answered the way a request with no brochure on file is.
    const spam = spamSignal(dto);
    if (spam) {
      const filtered = await this.prisma.websiteLead.create({
        data: {
          name: dto.name,
          email: dto.email,
          phone: dto.phone,
          message: `${BROCHURE_MESSAGE_PREFIX} ${property.name}.`,
          spam: true,
          spamReason: spam,
        },
      });
      this.logger.warn(`Filtered brochure request ${filtered.id} as spam (${spam}).`);
      return { id: filtered.id, emailed: false, hasBrochure: false };
    }

    // Counted before this request's own row is written. Filtered requests don't
    // count: a bot reusing someone's address must not use up their allowance.
    const recent = {
      message: { startsWith: BROCHURE_MESSAGE_PREFIX },
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      spam: false,
    };
    const [recentToSameAddress, recentSiteWide] = await Promise.all([
      this.prisma.websiteLead.count({ where: { ...recent, email: { equals: dto.email, mode: 'insensitive' } } }),
      this.prisma.websiteLead.count({ where: recent }),
    ]);

    const lead = await this.prisma.websiteLead.create({
      data: {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        message: `${BROCHURE_MESSAGE_PREFIX} ${property.name}.`,
      },
    });

    // This endpoint sends mail from the company's own address to any address it is
    // given, with a visitor-supplied name in the body. The per-IP limit stops one
    // sender; this stops anyone using it to flood one recipient. The enquiry is
    // still recorded — only the email is withheld.
    const flyerUrl = brochureUrlFor(property.detail);
    let outcome: BrochureOutcome;
    if (recentToSameAddress >= BROCHURE_EMAILS_PER_ADDRESS_PER_DAY) {
      this.logger.warn(`Brochure email withheld for ${property.slug}: daily limit reached for one address.`);
      outcome = { sent: false, reason: `this address already asked ${recentToSameAddress} times today, so the daily limit held it back` };
    } else if (recentSiteWide >= this.brochureDailyCap) {
      this.logger.warn(`Brochure email withheld for ${property.slug}: site-wide daily cap of ${this.brochureDailyCap} reached.`);
      outcome = {
        sent: false,
        reason: `the site already sent ${recentSiteWide} brochures in the last 24 hours, so the site-wide daily limit of ${this.brochureDailyCap} held it back`,
      };
    } else {
      try {
        const result = await this.sendBrochureEmail(dto, property, flyerUrl);
        outcome = result.sent
          ? { sent: true, attached: result.attached }
          : { sent: false, reason: 'email is switched off on the server (MAIL_FROM or AWS_REGION unset)' };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // The lead id, not the visitor's address: logs outlive leads (security audit L6).
        this.logger.error(`Brochure email for lead ${lead.id} (${property.slug}) failed: ${message}`);
        outcome = { sent: false, reason: `the send failed (${message})` };
      }
    }

    this.inBackground(() =>
      this.notifyStaff(
        { id: lead.id, name: dto.name, email: dto.email, phone: dto.phone },
        { property: property.name, brochure: outcome, hasBrochure: Boolean(flyerUrl), record: property },
      ),
    );
    this.inBackground(async () => this.forwarder?.sendWaiting());

    return { id: lead.id, emailed: outcome.sent, hasBrochure: Boolean(flyerUrl) };
  }

  private async sendBrochureEmail(
    dto: BrochureRequestDto,
    property: { name: string; address: string | null; detail: unknown },
    flyerUrl: string | null,
  ): Promise<{ sent: boolean; attached: boolean }> {
    const d = (property.detail ?? {}) as Record<string, any>;
    const overview: string = typeof d.overview?.body === 'string' ? d.overview.body : '';

    let attachment;
    if (flyerUrl) {
      // Bounded and timed out: this URL comes from the CMS, and a slow or
      // enormous file would otherwise hold the request open and push a
      // multi-megabyte buffer through the mail path. SES caps a message at
      // 40 MB; well under that is the only sane budget for a brochure.
      // fetchPublicPdf also refuses private addresses and anything that is not
      // a real PDF, and never throws: a refusal costs the attachment, not the email.
      const pdf = await fetchPublicPdf(flyerUrl, { maxBytes: BROCHURE_MAX_BYTES, timeoutMs: 10_000 });
      if (pdf.ok) {
        attachment = { filename: pdf.filename, contentType: 'application/pdf', content: pdf.body };
      } else {
        this.logger.warn(`Brochure for ${property.name} not attached: ${pdf.reason}.`);
      }
    }

    const lines = [
      `Hi ${dto.name},`,
      '',
      attachment
        ? `Thanks for your interest in ${property.name}. The brochure is attached.`
        : `Thanks for your interest in ${property.name}. Our team will send the brochure across shortly.`,
      '',
      property.address ? `${property.name} — ${property.address}` : property.name,
      ...(overview ? ['', overview] : []),
      '',
      'If you would like to arrange a tour or talk through availability, just reply to this email.',
      '',
      'Prime Developers',
    ];

    const sent = await this.mail.send({
      to: dto.email,
      subject: `${property.name} — brochure`,
      text: lines.join('\n'),
      attachments: attachment ? [attachment] : undefined,
    });
    return { sent, attached: Boolean(attachment) };
  }

  /**
   * Runs `work` after the response, not before it. The staff email is for the
   * team, not the visitor: waiting on it meant a stalled SES call held the
   * visitor's request open until it errored, and they sent the form again — a
   * duplicate lead. Anything it throws is logged.
   */
  private inBackground(work: () => Promise<unknown>) {
    void Promise.resolve()
      .then(work)
      .catch((err) =>
        this.logger.error(`Lead notification failed: ${err instanceof Error ? err.message : String(err)}`),
      );
  }

  /**
   * Tells the sales inbox a lead came in. Until this existed the only way to
   * learn of one was to open /admin/leads, so an enquiry could sit unseen for
   * days.
   *
   * Never throws. The lead is already written by the time this runs, and a
   * mail problem — SES still in its sandbox, an unverified sender — costs the
   * notification, not the enquiry. A failure is logged, as the brochure's is.
   * Every inbox is sent to at once, so one slow recipient holds up no other.
   */
  async notifyStaff(
    lead: {
      id: string;
      name: string;
      email: string;
      phone?: string | null;
      message?: string | null;
      source?: string | null;
      context?: unknown;
      unitLabel?: string | null;
      buildingLabel?: string | null;
    },
    extra: { property?: string | null; brochure?: BrochureOutcome; hasBrochure?: boolean; record?: EnquiryProperty | null } = {},
  ): Promise<void> {
    const brochure = extra.brochure;
    const unit = lead.unitLabel
      ? [`Unit ${lead.unitLabel}`, lead.buildingLabel, extra.property].filter(Boolean).join(' · ')
      : null;
    const subject = oneLine(
      brochure
        ? `Brochure request: ${extra.property ?? 'a property'} — ${lead.name}`
        : `New enquiry from ${lead.name}${unit ? ` — ${unit}` : ''}`,
    );

    const context = Object.entries(contextOf(lead.context)).flatMap(([key, value]) => field(key, value));

    const lines = [
      brochure ? 'Someone asked for a brochure on the website.' : 'A new enquiry came in through the website.',
      '',
      ...field('Name', lead.name),
      ...field('Email', lead.email),
      ...field('Phone', lead.phone),
      ...field('Form', brochure ? null : lead.source),
      ...field('Property', brochure ? extra.property : null),
      ...field('Unit', unit),
      ...context,
      ...(lead.message?.trim() ? ['', 'Message:', lead.message.trim()] : []),
      ...(brochure ? ['', this.brochureLine(brochure, extra.hasBrochure)] : []),
      '',
      this.adminUrl ? `Open it in the admin: ${this.adminUrl}#lead-${lead.id}` : 'It is in the admin, under Leads.',
      'Reply to this email to answer them directly.',
    ];

    const text = lines.join('\n');
    const html = this.siteUrl
      ? staffEnquiryEmail({
          siteUrl: this.siteUrl,
          subject,
          kind: brochure ? 'Brochure request' : 'New enquiry',
          lead,
          about: enquiryAbout(extra.record ?? null, lead, this.siteUrl),
          details: [
            ...(brochure || !lead.source ? [] : [['Form', FORM_NAMES[lead.source] ?? lead.source]]),
            ...(unit ? [['Unit', unit]] : extra.property ? [['Property', extra.property]] : []),
            ...Object.entries(contextOf(lead.context)).map(([key, value]) => [CONTEXT_LABELS[key] ?? key, String(value ?? '').trim()]),
          ].filter((row): row is [string, string] => Boolean(row[1])),
          note: brochure ? this.brochureLine(brochure, extra.hasBrochure) : undefined,
          adminLink: this.adminUrl && `${this.adminUrl}#lead-${lead.id}`,
          text,
        }).html
      : undefined;
    const results = await Promise.allSettled(
      this.notifyTo.map((to) => this.mail.send({ to, subject, text, html, replyTo: lead.email })),
    );
    results.forEach((result, i) => {
      if (result.status === 'rejected') {
        const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
        this.logger.error(`Lead notification for ${lead.id} to ${this.notifyTo[i]} failed: ${reason}`);
      }
    });
  }

  /**
   * The property behind an enquiry: the one it names, or else the one whose page
   * it was sent from. A page address is typed by whoever sends the form, so it is
   * only ever used to look a property up.
   */
  private async propertyAskedAbout(propertyId: string | undefined, context: unknown): Promise<EnquiryProperty | null> {
    const slug = String(contextOf(context).sourcePath ?? '').match(/^\/properties\/([a-z0-9-]+)(?:[/?#]|$)/)?.[1];
    if (!propertyId && !slug) return null;
    return this.prisma.property.findUnique({
      where: propertyId ? { id: propertyId } : { slug: slug! },
      select: PROPERTY_FOR_EMAIL,
    });
  }

  /**
   * Tells the customer their enquiry arrived. Never throws, for the same reason
   * notifyStaff does not.
   */
  private async confirmToCustomer(
    lead: { id: string; name: string; email: string },
    asked: { unitLabel?: string; buildingLabel?: string },
    property: EnquiryProperty | null,
  ): Promise<void> {
    if (!this.siteUrl) return;
    try {
      // This enquiry is already saved, so it is counted too. The site-wide ceiling
      // is the brochure emails' one: both spend the same sending reputation.
      const recent = { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }, spam: false };
      const [toSameAddress, siteWide] = await Promise.all([
        this.prisma.websiteLead.count({ where: { ...recent, email: { equals: lead.email, mode: 'insensitive' } } }),
        this.prisma.websiteLead.count({ where: recent }),
      ]);
      if (toSameAddress > CONFIRMATIONS_PER_ADDRESS_PER_DAY || siteWide > this.brochureDailyCap) {
        this.logger.warn(`Confirmation email for lead ${lead.id} withheld: daily limit reached.`);
        return;
      }

      const sections = await this.prisma.content.findMany({ where: { section: { in: ['contact_page', 'footer'] } } });
      const saved = (section: string) => (sections.find((row) => row.section === section)?.data ?? {}) as Record<string, any>;
      const [contactPage, footer] = [saved('contact_page'), saved('footer')];
      const socials = (Array.isArray(contactPage.socials) ? contactPage.socials : [])
        .map((s: any) => ({ label: String(s?.label ?? '').trim(), href: httpsUrl(s?.href) }))
        .filter((s: any): s is { label: string; href: string } => Boolean(s.label && s.href));
      const isWhatsapp = (s: { href: string }) => /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(s.href);
      const contact = {
        phone: String(contactPage.phone || footer.phone || DEFAULT_PHONE),
        email: String(contactPage.email || footer.email || DEFAULT_LEADS_NOTIFY_TO),
        whatsapp: socials.find(isWhatsapp)?.href,
      };

      const message = enquiryEmail({
        name: lead.name,
        siteUrl: this.siteUrl,
        about: enquiryAbout(property, asked, this.siteUrl),
        contact,
        socials: socials.filter((s: { href: string }) => !isWhatsapp(s)),
      });
      await this.mail.send({ to: lead.email, ...message, replyTo: contact.email });
    } catch (err) {
      // The lead id, not the address: logs outlive leads (security audit L6).
      this.logger.error(`Confirmation email for lead ${lead.id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Said plainly. When the brochure did not go, the visitor was told the team
  // would send it — and this email is the only place that team finds out the
  // job is now theirs.
  private brochureLine(outcome: BrochureOutcome, hasBrochure?: boolean): string {
    if (outcome.sent && outcome.attached) return 'Brochure: emailed to them, attached.';
    if (outcome.sent) {
      return hasBrochure
        ? 'Brochure: NOT attached. The file on record could not be fetched or is too large; they were told the team will send it, so please do.'
        : 'Brochure: none on file for this property. They were told the team will send it, so please do.';
    }
    return `Brochure: NOT emailed, because ${outcome.reason}. Please send it to them yourself.`;
  }

  /**
   * Writes the lead and its unit attribution in one transaction.
   *
   * The browser previously did this as two independent inserts, so a failed
   * attribution left a lead with no record of what it was about — and the
   * failure was only ever console.error'd, invisible to anyone who could act
   * on it. Either both rows land or neither does.
   */
  async create(dto: CreateLeadDto) {
    const { propertyId, unitLabel, buildingLabel, honeypot: _honeypot, fillMs: _fillMs, ...lead } = dto;

    const wantsAttribution = Boolean(propertyId || unitLabel);
    if (wantsAttribution && !(propertyId && unitLabel)) {
      throw new BadRequestException(
        'propertyId and unitLabel must be provided together to attribute a lead to a unit',
      );
    }

    // A submission that trips a spam check is written all the same, flagged,
    // and answered exactly as a real one — publicLead() leaves the flag out —
    // so a bot learns nothing, and a person caught by mistake is still in the
    // admin under "Show filtered". It just gets no staff email.
    const spam = spamSignal(dto);

    let created;
    try {
      created = await this.prisma.websiteLead.create({
        data: {
          ...lead,
          ...(spam && { spam: true, spamReason: spam }),
          ...(wantsAttribution && {
            unitAttributions: {
              create: {
                propertyId: propertyId!,
                unitLabel: unitLabel!,
                buildingLabel: buildingLabel ?? null,
              },
            },
          }),
        },
        include: { unitAttributions: true },
      });
    } catch (err) {
      // A stale propertyId is a client-side problem, not a server fault — the
      // property may have been deleted while the visitor had the page open.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new BadRequestException(`No property with id "${propertyId}"`);
      }
      throw err;
    }

    if (spam) {
      this.logger.warn(`Filtered ${lead.source ?? 'contact'} lead ${created.id} as spam (${spam}).`);
      return publicLead(created);
    }

    // After the response: the team's email and the customer's, each on its own,
    // so neither waits for the other. A failed property lookup only costs the
    // emails their card.
    const saved = created;
    const asked = { unitLabel, buildingLabel };
    const record = this.propertyAskedAbout(propertyId, lead.context).catch(() => null);
    this.inBackground(async () => {
      const property = await record;
      await this.notifyStaff({ ...saved, ...asked }, { property: property?.name ?? null, record: property });
    });
    this.inBackground(async () => this.confirmToCustomer(saved, asked, await record));
    this.inBackground(async () => this.forwarder?.sendWaiting());
    return publicLead(created);
  }

  /**
   * One page of leads, newest first — the inbox, or with `filtered` the ones
   * the spam checks caught.
   *
   * The cursor is the last lead the admin holds, as (createdAt, id), compared
   * as a pair: a lead deleted since still marks a place in the order, where an
   * id-only cursor found nothing and ended the list. The id breaks ties.
   * Ordered and compared at millisecond precision, because that is all of
   * `createdAt` the cursor carries after a trip through JSON; the column holds
   * microseconds, and comparing those against a truncated value would skip a
   * lead written in the same millisecond as the cursor.
   *
   * Two queries: the page's ids in that order (SQL Prisma can't express), then
   * the leads with their attributions.
   */
  async findAll(query: ListLeadsQueryDto = {}) {
    const take = query.limit ?? LEADS_PAGE_DEFAULT;
    const spam = query.filtered === 'true';
    const after =
      query.before && query.beforeId
        ? Prisma.sql`AND (date_trunc('milliseconds', created_at), id) < (${new Date(query.before)}::timestamptz, ${query.beforeId}::uuid)`
        : Prisma.empty;
    const page = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM website_leads
      WHERE spam = ${spam} ${after}
      ORDER BY date_trunc('milliseconds', created_at) DESC, id DESC
      LIMIT ${take}`;
    if (!page.length) return [];

    const position = new Map(page.map((row, i) => [row.id, i]));
    const leads = await this.prisma.websiteLead.findMany({
      where: { id: { in: page.map((row) => row.id) } },
      include: { unitAttributions: true },
    });
    return leads.sort((a, b) => position.get(a.id)! - position.get(b.id)!);
  }

  /**
   * Counts for the admin's badge and filter chips, from the database rather
   * than from however many leads the admin happens to have loaded.
   */
  async summary() {
    const [groups, filtered] = await Promise.all([
      this.prisma.websiteLead.groupBy({ by: ['status'], where: { spam: false }, _count: { _all: true } }),
      this.prisma.websiteLead.count({ where: { spam: true } }),
    ]);
    const byStatus: Record<string, number> = {};
    for (const group of groups) byStatus[group.status] = group._count._all;
    return { byStatus, total: Object.values(byStatus).reduce((sum, n) => sum + n, 0), filtered };
  }

  async update(id: string, changes: { status?: string; spam?: boolean }) {
    const data: Prisma.WebsiteLeadUpdateInput = {};
    if (changes.status !== undefined) data.status = changes.status;
    if (changes.spam !== undefined) data.spam = changes.spam;
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to change: send status, spam or both.');
    await this.assertExists(id);
    return this.prisma.websiteLead.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.assertExists(id);
    // Attributions cascade — the FK is ON DELETE CASCADE.
    await this.prisma.websiteLead.delete({ where: { id } });
  }

  private async assertExists(id: string) {
    const found = await this.prisma.websiteLead.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new NotFoundException(`No lead with id "${id}"`);
  }
}

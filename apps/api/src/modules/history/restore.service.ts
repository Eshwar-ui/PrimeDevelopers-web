import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { uniqueAsConflict } from '../../common/unique-conflict';
import type { Actor } from '../../common/actor/actor';
import { newlyPublic } from '../properties/editor-view';
import { HistoryService } from './history.service';
import { restoredDetail } from './restore';

type Row = Record<string, any>;
type Tx = Prisma.TransactionClient;

const PROPERTY_FIELDS = ['slug', 'name', 'address', 'category', 'image', 'gallery', 'sortOrder', 'published'] as const;
/** The headline counts: the tracker's while the property is linked to one. */
const COUNTS = ['buildings', 'sold', 'available'] as const;
const NEWS_FIELDS = ['slug', 'title', 'excerpt', 'body', 'coverImage', 'sortOrder', 'published', 'publishedAt'] as const;

const pick = (row: Row, keys: readonly string[]) => Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));

/** Puts an item back to how it was before one change. Itself a change, so it can be undone the same way. */
@Injectable()
export class RestoreService {
  constructor(
    private prisma: PrismaService,
    private history: HistoryService,
  ) {}

  async restore(versionId: string, actor: Actor): Promise<{ entity: string; entityKey: string; slug?: string; previousSlug?: string }> {
    const version = await this.prisma.websiteVersion.findUnique({ where: { id: versionId } });
    if (!version) throw new NotFoundException('That version is no longer kept.');
    const before = version.before as Row | null;

    return uniqueAsConflict('Something else on the website has taken its page address since. Change that one first.', () =>
      this.prisma.$transaction(async (tx) => {
        if (version.entity === 'content') return this.content(tx, version.entityKey, before, actor);
        if (!before) throw new ConflictException('There is nothing before this version to go back to.');
        if (version.entity === 'news') return this.news(tx, version.entityKey, before, actor);
        if (version.action === 'link') return this.link(tx, version.entityKey, before, actor);
        return this.property(tx, version.entityKey, before, actor);
      }),
    );
  }

  private async content(tx: Tx, section: string, before: Row | null, actor: Actor) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`content:${section}`}))`;
    const now = await tx.content.findUnique({ where: { section } });
    if (before === null) {
      // It had never been saved: without its row the site shows the built-in text.
      if (now) await tx.content.delete({ where: { section } });
    } else {
      const updatedAt = new Date(Math.max(Date.now(), (now?.updatedAt.getTime() ?? 0) + 1));
      await tx.content.upsert({ where: { section }, create: { section, data: before, updatedAt }, update: { data: before, updatedAt } });
    }
    await this.history.record(tx, { entity: 'content', entityKey: section, label: section, action: 'restore', before: now?.data ?? null, after: before, actor });
    return { entity: 'content', entityKey: section };
  }

  private async news(tx: Tx, id: string, before: Row, actor: Actor) {
    await tx.$queryRaw`SELECT id FROM news WHERE id = ${id}::uuid FOR UPDATE`;
    const now = await tx.news.findUnique({ where: { id } });
    const data = pick(before, NEWS_FIELDS) as Prisma.NewsCreateInput;
    const saved = now
      ? await tx.news.update({ where: { id }, data: { ...data, updatedAt: new Date(Math.max(Date.now(), now.updatedAt.getTime() + 1)) } })
      : await tx.news.create({ data: { ...data, id, createdAt: before.createdAt } });
    await this.history.record(tx, { entity: 'news', entityKey: id, label: saved.title, action: 'restore', before: now, after: saved, actor });
    return { entity: 'news', entityKey: id, slug: saved.slug };
  }

  private async link(tx: Tx, id: string, before: Row, actor: Actor) {
    const now = await this.lockProperty(tx, id);
    if (!now) throw new NotFoundException('That property is no longer on the website.');
    const trackerProjectId = before.trackerProjectId ?? null;
    await tx.property.update({ where: { id }, data: { trackerProjectId } });
    // Kept as a change of link, so that undoing it changes the link back and not the page.
    await this.history.record(tx, { entity: 'property', entityKey: id, label: now.name, action: 'link', before: now, after: { ...now, trackerProjectId }, actor });
    return { entity: 'property', entityKey: id, slug: now.slug };
  }

  private async property(tx: Tx, id: string, before: Row, actor: Actor) {
    const now = await this.lockProperty(tx, id);
    const detail = now ? restoredDetail(before.detail, now.detail) : (before.detail ?? {});

    // Someone took this off the public page since. Only a person who may see it
    // may put it back there.
    if (!actor.manage) {
      const shown = newlyPublic(now?.published ? now.detail : {}, before.published ? detail : {});
      if (shown.length) {
        throw new ForbiddenException(
          `That version shows an owner or a price the website no longer does: ${shown.slice(0, 3).join('; ')}. Ask someone who can see it to restore it.`,
        );
      }
    }

    const data: Row = { ...pick(before, PROPERTY_FIELDS), detail };
    if (!now?.trackerProjectId) Object.assign(data, pick(before, COUNTS));
    const saved = now
      ? await tx.property.update({
          where: { id },
          data: { ...data, updatedAt: new Date(Math.max(Date.now(), now.updatedAt.getTime() + 1)) },
        })
      : await tx.property.create({
          data: { ...data, id, createdAt: before.createdAt, trackerProjectId: await this.freeLink(tx, before.trackerProjectId) } as Prisma.PropertyCreateInput,
        });
    if (!now && Array.isArray(before.enquiries)) await this.returnEnquiries(tx, id, before.enquiries);
    await this.history.record(tx, { entity: 'property', entityKey: id, label: saved.name, action: 'restore', before: now, after: saved, actor });
    // Prime Tracker sends this page's enquiries by its address, so it is told when that moves.
    return { entity: 'property', entityKey: id, slug: saved.slug, ...(now && now.slug !== saved.slug && { previousSlug: now.slug }) };
  }

  /** Which units a deleted property's enquiries asked about, for the enquiries still here. */
  private async returnEnquiries(tx: Tx, propertyId: string, rows: Row[]) {
    const held = await tx.websiteLead.findMany({ where: { id: { in: rows.map((row) => row.leadId) } }, select: { id: true } });
    const ids = new Set(held.map((lead) => lead.id));
    await tx.websiteLeadUnitAttribution.createMany({
      data: rows
        .filter((row) => ids.has(row.leadId))
        .map((row) => ({ leadId: row.leadId, propertyId, unitLabel: row.unitLabel, buildingLabel: row.buildingLabel ?? null, createdAt: row.createdAt })),
      skipDuplicates: true,
    });
  }

  /** A deleted property's tracker project, unless another property has been linked to it since. */
  private async freeLink(tx: Tx, trackerProjectId: unknown): Promise<string | null> {
    if (typeof trackerProjectId !== 'string' || !trackerProjectId) return null;
    const taken = await tx.property.findUnique({ where: { trackerProjectId }, select: { id: true } });
    return taken ? null : trackerProjectId;
  }

  private async lockProperty(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM properties WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.property.findUnique({ where: { id } });
  }
}

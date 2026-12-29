import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';
import { PrismaService } from '../../prisma/prisma.service';
import type { Actor } from '../../common/actor/actor';

export type Entity = 'content' | 'property' | 'news';
export type Action = 'create' | 'update' | 'delete' | 'link' | 'restore';

/** How many earlier versions of one section, property or post are kept. */
export const KEEP_VERSIONS = 50;

type Row = Record<string, any>;

const plain = (value: unknown): Row => JSON.parse(JSON.stringify(value ?? {}));
const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Columns that move on every write and say nothing about what an editor changed. */
const IGNORED = new Set(['updatedAt', 'createdAt', 'trackerSyncedAt']);

/**
 * The fields that differ between two versions, by name. One level into `detail`
 * ("detail.gallery"), because on a property that one column holds nearly everything.
 */
export function changedFields(before: unknown, after: unknown): string[] {
  const a = plain(before);
  const b = plain(after);
  const out: string[] = [];
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (IGNORED.has(key) || isDeepStrictEqual(a[key], b[key])) continue;
    if (key !== 'detail' || !isObject(a[key]) || !isObject(b[key])) {
      out.push(key);
      continue;
    }
    for (const inner of new Set([...Object.keys(a[key]), ...Object.keys(b[key])])) {
      if (!isDeepStrictEqual(a[key][inner], b[key][inner])) out.push(`detail.${inner}`);
    }
  }
  return out.sort();
}

export interface VersionEntry {
  entity: Entity;
  entityKey: string;
  label: string;
  action: Action;
  /** The row before the change, or null when there was none. */
  before: unknown;
  /** The row after it, or null when it was deleted. */
  after: unknown;
  actor: Actor;
}

/** Keeps what each item looked like before every change, and who made it. */
@Injectable()
export class HistoryService {
  constructor(private prisma: PrismaService) {}

  /**
   * Called inside the change's own transaction, so there is never a change without
   * its earlier version, nor a version of a change that did not happen. A save that
   * changed nothing is not recorded: it would push a useful version out.
   */
  async record(tx: Prisma.TransactionClient, entry: VersionEntry): Promise<void> {
    const changed = changedFields(entry.before, entry.after);
    if (!changed.length) return;
    const { entity, entityKey, label, action, actor } = entry;
    await tx.websiteVersion.create({
      data: {
        entity,
        entityKey,
        label,
        action,
        before: entry.before == null ? Prisma.DbNull : (plain(entry.before) as Prisma.InputJsonValue),
        changed,
        actorId: actor.id,
        actorName: actor.name,
        actorVia: actor.via,
      },
    });
    await tx.$executeRaw`
      DELETE FROM website_versions WHERE id IN (
        SELECT id FROM website_versions WHERE entity = ${entity} AND entity_key = ${entityKey}
        ORDER BY created_at DESC, id DESC OFFSET ${KEEP_VERSIONS})`;
  }

  /**
   * The list of changes, newest first. What a version held is never sent: it can
   * include an owner's name or a price the person asking may not see.
   */
  async list(query: { entity?: string; key?: string; action?: string; before?: string; limit?: number }) {
    const rows = await this.prisma.websiteVersion.findMany({
      where: {
        ...(query.entity && { entity: query.entity }),
        ...(query.key && { entityKey: query.key }),
        ...(query.action && { action: query.action }),
        ...(query.before && { createdAt: { lt: new Date(query.before) } }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit ?? 30,
      select: { id: true, entity: true, entityKey: true, label: true, action: true, changed: true, actorName: true, actorVia: true, createdAt: true },
    });
    const deleted = await this.stillDeleted(rows);
    return rows.map((row) => ({
      ...row,
      // A new property or post has nothing before it; a page section goes back to
      // the site's built-in text. A deletion can be undone until it has been.
      restorable: row.action === 'create' ? row.entity === 'content' : row.action === 'delete' ? deleted.has(row.entityKey) : true,
    }));
  }

  private async stillDeleted(rows: { entity: string; entityKey: string; action: string }[]) {
    const keys = (entity: Entity) => rows.filter((r) => r.action === 'delete' && r.entity === entity).map((r) => r.entityKey);
    const gone = new Set([...keys('property'), ...keys('news')]);
    if (!gone.size) return gone;
    const [properties, posts] = await Promise.all([
      this.prisma.property.findMany({ where: { id: { in: keys('property') } }, select: { id: true } }),
      this.prisma.news.findMany({ where: { id: { in: keys('news') } }, select: { id: true } }),
    ]);
    for (const { id } of [...properties, ...posts]) gone.delete(id);
    return gone;
  }
}

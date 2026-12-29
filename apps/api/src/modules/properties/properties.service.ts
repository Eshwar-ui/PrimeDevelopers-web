import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { uniqueAsConflict } from '../../common/unique-conflict';
import type { Actor } from '../../common/actor/actor';
import { HistoryService } from '../history/history.service';
import { fromEditorDetail, hasNotes } from './editor-view';

const SLUG_TAKEN = 'Another property already uses that page address. Choose a different one.';

/**
 * Whether `detail` is the copy with pieces taken out, so they have to be put back. Someone
 * given full rights while their form was open still sends that copy.
 */
const fromEditor = (detail: unknown, actor?: Actor) => Boolean(actor && detail !== undefined && (!actor.manage || hasNotes(detail)));

@Injectable()
export class PropertiesService {
  constructor(
    private prisma: PrismaService,
    @Optional() private history?: HistoryService,
  ) {}

  /**
   * `includeUnpublished` is the single place the public/admin distinction is
   * expressed. It replaces the old `properties_public_read` RLS policy, which
   * filtered on `published = true` in the database. Callers must pass it
   * explicitly — there is no default, so a new caller cannot leak drafts by
   * forgetting.
   */
  findAll(includeUnpublished: boolean) {
    return this.prisma.property.findMany({
      where: includeUnpublished ? {} : { published: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async findBySlug(slug: string, includeUnpublished: boolean) {
    const property = await this.prisma.property.findUnique({ where: { slug } });
    if (!property || (!includeUnpublished && !property.published)) {
      // Same 404 either way: an unpublished property should be indistinguishable
      // from one that doesn't exist, or the draft slug leaks.
      throw new NotFoundException(`No property with slug "${slug}"`);
    }
    return property;
  }

  create(data: Prisma.PropertyCreateInput, actor?: Actor) {
    return uniqueAsConflict(SLUG_TAKEN, () =>
      this.prisma.$transaction(async (tx) => {
        const detail = fromEditor(data.detail, actor) ? (fromEditorDetail(data.detail, null) as Prisma.InputJsonValue) : data.detail;
        const row = await tx.property.create({ data: { ...data, detail } });
        await this.record(tx, 'create', null, row, actor);
        return row;
      }),
    );
  }

  /**
   * `expectedUpdatedAt` makes the write conditional: it lands only if the row
   * still carries that exact timestamp, and otherwise answers 409 with the
   * timestamp it does carry. Without it the write is unconditional.
   *
   * The editor used to check this itself — read, compare, then write — which
   * left a gap between the read and the write for another save (or a tracker
   * sync) to land in, unseen. Here the read and the write share a transaction
   * and the row is locked first (`FOR UPDATE`, the same lock the tracker sync
   * takes), so of two saves that both started from one version exactly one
   * wins and the other is told. The same lock is what lets the version kept in
   * the history be exactly the one this save replaced.
   */
  async update(id: string, data: Prisma.PropertyUpdateInput, expectedUpdatedAt?: string, actor?: Actor) {
    // An editor who sees only what is public works from a copy with pieces taken
    // out, and putting them back (editor-view.ts) relies on knowing which version
    // that copy was.
    if (fromEditor(data.detail, actor) && !expectedUpdatedAt) {
      throw new BadRequestException('Reload the page and make your change again.');
    }

    return uniqueAsConflict(SLUG_TAKEN, () =>
      this.prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ updated_at: Date }[]>`
          SELECT updated_at FROM properties WHERE id = ${id}::uuid FOR UPDATE`;
        if (!row) throw new NotFoundException(`No property with id "${id}"`);

        // Compared as milliseconds: the editor's copy came through JSON, which
        // carries milliseconds, and Prisma reads the column back the same way.
        const current = new Date(row.updated_at).getTime();
        if (expectedUpdatedAt && current !== new Date(expectedUpdatedAt).getTime()) {
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            message: 'This property was changed by someone else after you opened it.',
            updatedAt: new Date(current).toISOString(),
          });
        }

        const before = actor ? await tx.property.findUnique({ where: { id } }) : null;
        const changes = { ...data };
        if (fromEditor(data.detail, actor)) {
          changes.detail = fromEditorDetail(data.detail, before?.detail) as Prisma.InputJsonValue;
        }

        const saved = await tx.property.update({
          where: { id },
          // Always moves forward, even within the millisecond of the last write,
          // so the version just saved can never equal the one it replaced.
          data: { ...changes, updatedAt: new Date(Math.max(Date.now(), current + 1)) },
        });
        await this.record(tx, 'update', before, saved, actor);
        // Prime Tracker sends this page's enquiries by its address, so it is told when that moves.
        return before && before.slug !== saved.slug ? { ...saved, previousSlug: before.slug } : saved;
      }),
    );
  }

  /**
   * Links (or, with null, unlinks) the tracker project this property mirrors.
   * Leaves updatedAt alone, so an editor open on the property can still save.
   */
  setTrackerLink(id: string, trackerProjectId: string | null, actor?: Actor) {
    return uniqueAsConflict(`Tracker project ${trackerProjectId} is already linked to another property.`, () =>
      this.prisma.$transaction(async (tx) => {
        const before = await this.mustFind(tx, id);
        const saved = await tx.property.update({
          where: { id },
          data: { trackerProjectId },
          select: { id: true, slug: true, trackerProjectId: true, trackerSyncedAt: true },
        });
        await this.record(tx, 'link', before, { ...before, trackerProjectId }, actor);
        return saved;
      }),
    );
  }

  async remove(id: string, actor?: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.mustFind(tx, id);
      // Which units its enquiries asked about goes with it, so the history keeps that too.
      const enquiries = this.history && actor ? await tx.websiteLeadUnitAttribution.findMany({ where: { propertyId: id } }) : [];
      await tx.property.delete({ where: { id } });
      await this.record(tx, 'delete', enquiries.length ? { ...before, enquiries } : before, null, actor);
    });
  }

  private async mustFind(tx: Prisma.TransactionClient, id: string) {
    const found = await tx.property.findUnique({ where: { id } });
    if (!found) throw new NotFoundException(`No property with id "${id}"`);
    return found;
  }

  private async record(tx: Prisma.TransactionClient, action: 'create' | 'update' | 'delete' | 'link', before: any, after: any, actor?: Actor) {
    if (!actor || !this.history) return;
    const row = after ?? before;
    await this.history.record(tx, { entity: 'property', entityKey: row.id, label: row.name, action, before, after, actor });
  }
}

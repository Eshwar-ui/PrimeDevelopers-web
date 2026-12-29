import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { uniqueAsConflict } from '../../common/unique-conflict';
import type { Actor } from '../../common/actor/actor';
import { HistoryService } from '../history/history.service';

const SLUG_TAKEN = 'Another post already uses that page address. Choose a different one.';

@Injectable()
export class NewsService {
  constructor(
    private prisma: PrismaService,
    @Optional() private history?: HistoryService,
  ) {}

  findAll(includeUnpublished: boolean) {
    return this.prisma.news.findMany({
      where: includeUnpublished ? {} : { published: true },
      orderBy: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }],
    });
  }

  async findBySlug(slug: string, includeUnpublished: boolean) {
    const post = await this.prisma.news.findUnique({ where: { slug } });
    if (!post || (!includeUnpublished && !post.published)) {
      throw new NotFoundException(`No news post with slug "${slug}"`);
    }
    return post;
  }

  create(data: Prisma.NewsCreateInput, actor?: Actor) {
    return uniqueAsConflict(SLUG_TAKEN, () =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.news.create({ data });
        await this.record(tx, 'create', null, row, actor);
        return row;
      }),
    );
  }

  /** `expectedUpdatedAt` is the version the edit started from: a stale one is refused with 409 (see PropertiesService.update). */
  update(id: string, data: Prisma.NewsUpdateInput, expectedUpdatedAt?: string, actor?: Actor) {
    return uniqueAsConflict(SLUG_TAKEN, () =>
      this.prisma.$transaction(async (tx) => {
        const before = await this.lock(tx, id);
        const current = before.updatedAt.getTime();
        if (expectedUpdatedAt && current !== new Date(expectedUpdatedAt).getTime()) {
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            message: 'This post was changed by someone else after you opened it.',
            updatedAt: before.updatedAt.toISOString(),
          });
        }
        const saved = await tx.news.update({
          where: { id },
          data: { ...data, updatedAt: new Date(Math.max(Date.now(), current + 1)) },
        });
        await this.record(tx, 'update', before, saved, actor);
        return saved;
      }),
    );
  }

  async remove(id: string, actor?: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.lock(tx, id);
      await tx.news.delete({ where: { id } });
      await this.record(tx, 'delete', before, null, actor);
    });
  }

  private async lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM news WHERE id = ${id}::uuid FOR UPDATE`;
    const found = await tx.news.findUnique({ where: { id } });
    if (!found) throw new NotFoundException(`No news post with id "${id}"`);
    return found;
  }

  private async record(tx: Prisma.TransactionClient, action: 'create' | 'update' | 'delete', before: any, after: any, actor?: Actor) {
    if (!actor || !this.history) return;
    const row = after ?? before;
    await this.history.record(tx, { entity: 'news', entityKey: row.id, label: row.title, action, before, after, actor });
  }
}

import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Runs `work`, turning a unique-index refusal into a 409 a person can act on instead of a 500. */
export async function uniqueAsConflict<T>(message: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException(message);
    throw err;
  }
}

import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Who is making an admin request: a website login, or a person signed in to Prime Tracker. */
export interface Actor {
  id: string;
  name: string;
  email: string | null;
  /**
   * May see and change what the public site withholds: a sold unit's owner, what a
   * let or sold space went for. A website login always may, as before; the tracker
   * says so per person.
   */
  manage: boolean;
  via: 'website' | 'tracker';
}

/** Reads the tracker's actor header. Null for anything malformed. */
export function parseActor(header: string | undefined): Actor | null {
  if (!header) return null;
  try {
    const raw = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as Record<string, unknown>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 200) : '';
    if (!id || !name) return null;
    return { id, name, email: typeof raw.email === 'string' ? raw.email : null, manage: raw.manage === true, via: 'tracker' };
  } catch {
    return null;
  }
}

/** The actor for a request the guard has admitted. */
export function actorOf(req: { trackerActor?: Actor; user?: { sub?: string; id?: string; email?: string; name?: string | null } }): Actor {
  if (req.trackerActor) return req.trackerActor;
  const user = req.user ?? {};
  return {
    id: String(user.sub ?? user.id ?? ''),
    name: user.name || user.email || 'Website admin',
    email: user.email ?? null,
    manage: true,
    via: 'website',
  };
}

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => actorOf(ctx.switchToHttp().getRequest()));

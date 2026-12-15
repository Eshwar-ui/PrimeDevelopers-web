import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * The largest JSON body the API accepts.
 *
 * Express's default is 100 KB, and an admin save sends a property's whole
 * record: the CMS PATCHes `detail` in one piece, with every unit row, photo URL
 * and 3D tag in it. On 15 Dec 2026 Centro Plaza reached 99 KB once each of its
 * unit cards had photos (the save with alt text came to 137 KB and was refused
 * with a 413), so the next edit to that property would have failed with nothing
 * the editor could do about it. 1 MB leaves years of room and still refuses an
 * absurd body before it is parsed; nginx in front allows 12 MB, for uploads.
 */
export const JSON_BODY_LIMIT = '1mb';

/**
 * Registers the API's body parsers. Call before `listen()`.
 *
 * Nest adds its own JSON parser at startup only when none is registered yet, so
 * the JSON parser here replaces the default one (and its 100 KB limit) instead
 * of running beside it. `rawBody` from `NestFactory.create` still applies:
 * `app.useBodyParser` passes it through, and the Prime Tracker integration
 * verifies its HMAC over those raw bytes.
 */
export function useBodyParsers(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  // CSP violation reports (modules/csp) arrive as application/csp-report or
  // application/reports+json, which the JSON parser ignores. A text parser, not
  // a second JSON one: a JSON parser with these types in place of the one above
  // would leave every ordinary JSON body unparsed.
  app.useBodyParser('text', { type: ['application/csp-report', 'application/reports+json'], limit: '16kb' });
}

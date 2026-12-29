import { BadRequestException, Injectable } from '@nestjs/common';
import { MediaStorage } from '../media/media-storage';
import builtIn from './built-in-text.json';

/**
 * The text and pictures the website ships with, as data.
 *
 * They are written in the site's own code (ContentContext.jsx, data/capListings.js,
 * data/centroPlazaInfo.js), which this API cannot import. `pnpm content:defaults`
 * writes them to built-in-text.json, and a test in apps/web fails when the two
 * differ, so the file cannot fall behind.
 */
type Json = Record<string, unknown>;
const SECTIONS = builtIn.sections as Record<string, Json>;

/** Stands for the media address in the file, which differs between deployments. */
const MEDIA = '%MEDIA%';

@Injectable()
export class BuiltInContent {
  constructor(private media: MediaStorage) {}

  all(): { sections: Record<string, Json>; propertyInfo: Record<string, Json> } {
    const base = this.media.publicUrl('images', '').replace(/\/images\/$/, '');
    return JSON.parse(JSON.stringify(builtIn).replaceAll(MEDIA, base));
  }
}

const kind = (value: unknown) => (Array.isArray(value) ? 'a list' : value === null ? 'nothing' : typeof value === 'object' ? 'a group' : 'text');

/**
 * Refuses a section the site does not have, and a list where the page expects text
 * (or the reverse), which is what breaks a page. Only the shape: any wording is the
 * editor's to choose, and a field the built-in text does not have is let through.
 */
export function assertKnownSection(section: string, data: Record<string, unknown>): void {
  const shape = Object.prototype.hasOwnProperty.call(SECTIONS, section) ? SECTIONS[section] : null;
  if (!shape) throw new BadRequestException(`There is no "${section.slice(0, 60)}" section on the website.`);
  for (const [key, value] of Object.entries(data ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(shape, key) || value === null || shape[key] === null) continue;
    if (kind(value) !== kind(shape[key])) {
      throw new BadRequestException(`"${key}" in the ${section} section should be ${kind(shape[key])}, not ${kind(value)}.`);
    }
  }
}

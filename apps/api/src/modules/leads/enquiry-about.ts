import type { EnquiryEmailInput } from './enquiry-email';

/**
 * What an enquiry was about, for its two emails: the unit if the enquiry names
 * one we really have, otherwise the property.
 *
 * Everything here comes from our own record. The unit and building the form
 * sends are only used to look a unit up, never repeated: they arrive in the
 * page address, so anyone could put their own words there and have them mailed
 * to a stranger from the company's address.
 */

type About = NonNullable<EnquiryEmailInput['about']>;

export interface EnquiryProperty {
  slug: string;
  name: string;
  address: string | null;
  image: string | null;
  detail: unknown;
  published: boolean;
}

// The same words and colours as UNIT_STATUSES in apps/web/src/lib/unitStatus.js; a test compares them.
export const EMAIL_STATUSES: Record<string, { label: string; color: string }> = {
  available: { label: 'Available', color: '#3ecf7e' },
  'for-sale-with-tenant': { label: 'For Sale with Tenant', color: '#b98af5' },
  'under-contract': { label: 'Under Contract', color: '#fca42e' },
  leased: { label: 'Leased', color: '#4fb0ea' },
  sold: { label: 'Sold', color: '#ee5a52' },
  'coming-soon': { label: 'Coming Soon', color: '#f2df5c' },
};

const text = (value: unknown) => String(value ?? '').trim();
const norm = (value: unknown) => text(value).toLowerCase();
// labelSlug() in apps/web/src/lib/units.js, which is what the unit pages' addresses are made with.
const slug = (value: unknown) => norm(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function size(value: unknown): string | undefined {
  const typed = text(value);
  if (!/\d/.test(typed)) return undefined;
  const grouped = typed.replace(/\d[\d,]*/g, (n) => Number(n.replace(/,/g, '')).toLocaleString('en-US'));
  return /^[\d,.\s–—-]+$/.test(typed) ? `${grouped} SF` : grouped;
}

/** An uploaded photo at a size an email can carry; any other https picture as it is. */
function photo(url: unknown, site: string): string | undefined {
  const source = text(url);
  const stored = source.match(/^(?:https:\/\/[^/]+)?\/media\/images\/([^?#]+)$/);
  if (stored) return `${site}/api/img/images/${stored[1]}?width=640&quality=75`;
  return /^https:\/\//.test(source) ? source : undefined;
}

export function enquiryAbout(
  property: EnquiryProperty | null,
  asked: { unitLabel?: string | null; buildingLabel?: string | null },
  siteUrl: string,
): About | undefined {
  if (!property?.published) return undefined;
  const site = siteUrl.replace(/\/+$/, '');
  const detail = (property.detail ?? {}) as Record<string, any>;
  const buildings: any[] = Array.isArray(detail.floorPlans?.buildings) ? detail.floorPlans.buildings : [];

  const matches = asked.unitLabel
    ? buildings.flatMap((building) =>
        (Array.isArray(building?.unitList) ? building.unitList : [])
          .filter(
            (unit: any) =>
              !unit?.hidden &&
              norm(unit?.label) === norm(asked.unitLabel) &&
              (!asked.buildingLabel || norm(building.building) === norm(asked.buildingLabel)),
          )
          .map((unit: any) => ({ building, unit })),
      )
    : [];

  // Two buildings can both have a 101. Without a building to choose by, name neither.
  if (matches.length !== 1) {
    return {
      title: property.name,
      address: property.address || undefined,
      path: `/properties/${property.slug}`,
      photo: photo(property.image, site),
    };
  }

  const { building, unit } = matches[0];
  const status = EMAIL_STATUSES[text(unit.status)] ?? EMAIL_STATUSES.available;
  const offer = status === EMAIL_STATUSES.available ? text(unit.offer) : '';
  const images: unknown[] = Array.isArray(unit.images) ? unit.images : [];
  return {
    title: `Unit ${text(unit.label).split('+').map((part) => part.trim()).filter(Boolean).join(' + ')}`,
    place: [text(building.building), property.name].filter(Boolean).join(', '),
    address: property.address || undefined,
    size: size(unit.size),
    status: { label: offer || status.label, color: status.color },
    path: `/properties/${property.slug}/units/${slug(building.building)}/${slug(unit.label)}`,
    photo: photo(images.find((image) => text(image)) ?? property.image, site),
  };
}

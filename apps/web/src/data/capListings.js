/**
 * The `cap_listings` section as shipped — the fallback until the admin's
 * CAP / NNN page first saves. See lib/capListings.js for the shape.
 *
 * Transcribed from the client's "CAP & NNN Property Listings" sheets (three
 * pages, seventeen deals) and brought up to their calculator workbook of
 * 28 Dec 2026, which added four. Two things were deliberately not
 * copied: price per SF, which is worked out from price and size (the Devi
 * Liquor sheet's printed figure doesn't match its own numbers), and nothing
 * was "corrected" — where a sheet's cap rate disagrees with rent over price
 * (Bawarchi), the printed cap rate stands and the admin flags
 * the difference for someone who knows the deal to settle.
 *
 * Photos and logos were cut from those sheets and uploaded to the images
 * bucket under cap/. The sheet photos are small (about 310x400); replacing
 * one from the admin is the way to sharpen it.
 */

import { MEDIA_BASE } from '../lib/images'
import { CALCULATOR_DEFAULTS } from '../lib/capCalculator'

const IMG = `${MEDIA_BASE}/images/cap/`
const photo = (key) => `${IMG}${key}/photo.jpg`
const logo = (key) => `${IMG}${key}/logo.png`

const LEWISVILLE = '2601 State Hwy 121, Lewisville, TX'
const LEANDER_15101 = '15101 Ronald Reagan Blvd, Leander, TX'
const LEANDER_14300 = '14300 Ronald Reagan Blvd, Leander, TX'
const LEANDER_15901 = '15901 Ronald Reagan Blvd, Leander, TX'

// `propertySlug` / `unitLabel` link a deal to the site's own records where the
// address matches one. 15101 Ronald Reagan Blvd has no property in the CMS, so
// those seven stand alone. A unit is linked only where the label matches one
// record exactly — Devi's 201, 202 are two records, so that one
// links to Centro Plaza without naming a unit.
const deal = (fields) => ({
  published: true,
  tagline: '',
  logo: '',
  photos: [],
  propertySlug: '',
  unitLabel: '',
  summary: '',
  highlights: [],
  flyerUrl: '',
  ...fields,
})

export const CAP_LISTINGS_DEFAULTS = {
  eyebrow: 'CAP & NNN',
  heading: 'CAP & NNN property listings',
  intro: 'Income-producing properties structured for CAP / NNN investment — tenants cover taxes, insurance and maintenance.',
  contacts: [
    { name: 'Malik Gilakattula', phone: '+1 (512) 761-8025' },
    { name: 'Raju Padigala', phone: '+1 (512) 866-3485' },
  ],
  email: 'sales@theprimedeveloper.com',
  disclaimer:
    'Real estate investments are subject to risk, and no assurance of returns is made; investors should seek independent legal, tax, and financial advice before investing.',
  // The deal-page calculator's loan options and assumptions — the client's
  // Loan Price Sheet. Edited on the admin's CAP / NNN page settings.
  calculator: CALCULATOR_DEFAULTS,
  items: [
    deal({ id: 'cap-ns-retail-516', slug: 'ns-retail-e-commerce-unit-516', status: 'listed', tenant: 'N & S', tagline: 'Retail e-commerce', photo: photo('ns-retail-e-commerce'), address: LEWISVILLE, propertySlug: 'pow-lewisville', units: '516', sf: 1815, price: 642231, capRate: 6.5, leaseTerm: 3, rent: 41745, nnn: 23595 }),
    deal({ id: 'cap-spot-fusion-101', slug: 'spot-fusion-kitchen-unit-101', status: 'listed', tenant: 'SPOT Fusion Kitchen', address: LEANDER_14300, propertySlug: 'centro-plaza', unitLabel: '101', units: '101', sf: 1296, price: 1267959, capRate: 5.5, leaseTerm: 15, rent: 69737.76, nnn: 16848 }),
    deal({ id: 'cap-brass-tap-300', slug: 'the-brass-tap-unit-300', status: 'listed', tenant: 'The Brass Tap', address: LEANDER_15101, propertySlug: 'reagan-crossing', unitLabel: '300', units: '300', sf: 3200, price: 1973527, capRate: 5.5, leaseTerm: 10, rent: 108544, nnn: 32000 }),
    deal({ id: 'cap-malabar-901', slug: 'malabar-gold-diamonds-unit-901', status: 'listed', tenant: 'Malabar Gold & Diamonds', address: LEANDER_15101, propertySlug: 'reagan-crossing-phase-2', unitLabel: '901', units: '901', sf: 4301, price: 2737000, capRate: 5.5, leaseTerm: 15, rent: 150535, nnn: 51612 }),
    // Three suites as one deal. Its term is a range, which `leaseTerm` cannot hold, so the summary says it.
    deal({ id: 'cap-reagan-building-9', slug: 'reagan-crossing-building-9', status: 'listed', tenant: 'Reagan Crossing Building 9', tagline: 'Malabar Gold & Diamonds, Jeremiah\'s Italian Ice and one vacant unit', address: LEANDER_15101, propertySlug: 'reagan-crossing-phase-2', units: '901, 902A, 902B', sf: 6796, price: 4436164, capRate: 5.5, rent: 205390, nnn: 67459, summary: 'The whole building in one purchase. Units 901 and 902B are leased for 10 to 15 years; unit 902A is vacant. The 5.5% cap rate applies to the two leased units, and the price includes $701,800 for 902A.' }),
    deal({ id: 'cap-ojas-102', slug: 'ojas-natural-foods-unit-102', status: 'listed', tenant: 'OJAS Natural Foods', tagline: 'Organic · Artisanal · Premium', logo: logo('ojas-natural-foods'), photo: photo('ojas-natural-foods'), address: LEANDER_15101, propertySlug: 'reagan-crossing', unitLabel: '102', units: '102', sf: 1430, price: 884000, capRate: 5.5, leaseTerm: 15, rent: 48620, nnn: 18590 }),
    deal({ id: 'cap-jeremiahs-902b', slug: 'jeremiahs-italian-ice-unit-902-b', status: 'listed', tenant: "Jeremiah's Italian Ice", logo: logo('jeremiahs-italian-ice'), photo: photo('jeremiahs-italian-ice'), address: LEANDER_15101, propertySlug: 'reagan-crossing-phase-2', unitLabel: '902B', units: '902-B', sf: 1219, price: 997364, capRate: 5.5, leaseTerm: 10, rent: 54855, nnn: 15847 }),
    deal({ id: 'cap-smoke-shop-1108', slug: 'smoke-shop-unit-1108', status: 'listed', tenant: 'Smoke Shop', photo: photo('smoke-shop'), address: LEANDER_15101, propertySlug: 'reagan-crossing-phase-2', unitLabel: '1108', units: '1108', sf: 1968, price: 1049600, capRate: 6, leaseTerm: 10, rent: 62976, nnn: 25584 }),
    deal({ id: 'cap-seven-oaks-702', slug: 'seven-oaks-coffee-unit-702', status: 'under-contract', tenant: 'Seven Oaks Coffee', logo: logo('seven-oaks-coffee'), photo: photo('seven-oaks-coffee'), address: LEANDER_15101, propertySlug: 'reagan-crossing', unitLabel: '702', units: '702', sf: 1804, price: 1183091, capRate: 5.5, leaseTerm: 10, rent: 65070, nnn: 23452 }),
    deal({ id: 'cap-srishti-1201', slug: 'srishti-unit-1201', status: 'listed', tenant: 'Srishti', tagline: 'Discover India', logo: logo('srishti'), photo: photo('srishti'), address: LEANDER_15101, propertySlug: 'reagan-crossing-phase-2', unitLabel: '1201', units: '1201', sf: 1927, price: 1124083, capRate: 6, leaseTerm: 10, rent: 67445, nnn: 25051 }),
    deal({ id: 'cap-liquor-shop-1101', slug: 'liquor-shop-unit-1101-1102', status: 'listed', tenant: 'Liquor Shop', photo: photo('liquor-shop'), address: LEANDER_15101, propertySlug: 'reagan-crossing-phase-2', unitLabel: '1101', units: '1101, 1102', sf: 2834, price: 1511467, capRate: 6, leaseTerm: 10, rent: 90688, nnn: 36842 }),
    deal({ id: 'cap-harvest-depot-513', slug: 'harvest-depot-unit-513-515', status: 'listed', tenant: 'Harvest Depot', tagline: 'Without mezzanine', logo: logo('harvest-depot'), photo: photo('harvest-depot'), address: LEWISVILLE, propertySlug: 'pow-lewisville', units: '513, 515', sf: 3150, price: 1526538, capRate: 6.5, leaseTerm: 5, rent: 99225, nnn: 40950 }),
    deal({ id: 'cap-brickerz-203', slug: 'brickerz-club-unit-203-204', status: 'under-contract', tenant: 'BrickerZ Club', logo: logo('brickerz-club'), photo: photo('brickerz-club'), address: LEANDER_14300, propertySlug: 'centro-plaza', unitLabel: '203+204', units: '203, 204', sf: 3020, price: 1702182, capRate: 5.5, leaseTerm: 10, rent: 93620, nnn: 39260 }),
    deal({ id: 'cap-mohey-700', slug: 'mohey-manyavar-unit-700-701', status: 'under-contract', tenant: 'Mohey Manyavar', logo: logo('mohey-manyavar'), photo: photo('mohey-manyavar'), address: LEANDER_15101, propertySlug: 'reagan-crossing', unitLabel: '700', units: '700, 701', sf: 3050, price: 1885454, capRate: 5.5, leaseTerm: 10, rent: 103700, nnn: 39650 }),
    deal({ id: 'cap-braeburn-501', slug: 'braeburn-unit-501', status: 'listed', tenant: 'Braeburn', tagline: 'Systems & thermostats', logo: logo('braeburn'), photo: photo('braeburn'), address: LEWISVILLE, propertySlug: 'pow-lewisville', units: '501', sf: 5530, price: 2212000, capRate: 6, leaseTerm: 15, rent: 132720, nnn: 71890 }),
    deal({ id: 'cap-kids-activity-605', slug: 'kids-activity-studio-unit-605', status: 'under-contract', tenant: 'Kids Activity Studio', photo: photo('kids-activity-studio'), address: LEANDER_14300, propertySlug: 'centro-plaza', unitLabel: '605', units: '605', sf: 1057, price: 510883, capRate: 6, leaseTerm: 15, rent: 30653, nnn: 13741 }),
    deal({ id: 'cap-perfect-posture-410', slug: 'perfect-posture-unit-410', status: 'under-contract', tenant: 'Perfect Posture', logo: logo('perfect-posture'), photo: photo('perfect-posture'), address: LEANDER_15901, propertySlug: 'pow-leander', units: '410', sf: 1650, price: 715000, capRate: 6, leaseTerm: 10, rent: 42900, nnn: 11550 }),
    deal({ id: 'cap-mugdha-103', slug: 'mugdha-dallas-unit-103', status: 'under-contract', tenant: 'Mugdha Dallas', tagline: 'South India wedding mall', logo: logo('mugdha-dallas'), photo: photo('mugdha-dallas'), address: LEANDER_14300, propertySlug: 'centro-plaza', unitLabel: '103', units: '103', sf: 1511, price: 934073, capRate: 5.5, leaseTerm: 15, rent: 51374, nnn: 19643 }),
    deal({ id: 'cap-three-wheels-335', slug: 'three-wheels-strength-unit-335', status: 'sold', tenant: 'Three Wheels Strength', logo: logo('three-wheels-strength'), photo: photo('three-wheels-strength'), address: LEANDER_15901, propertySlug: 'pow-leander', units: '335', sf: 1650, price: 715000, capRate: 6, leaseTerm: 10, rent: 42900, nnn: 35919 }),
    deal({ id: 'cap-devi-liquor-201', slug: 'devi-liquor-unit-201-202', status: 'sold', tenant: 'Devi Liquor', tagline: 'Fine wine & liquor', logo: logo('devi-liquor'), photo: photo('devi-liquor'), address: LEANDER_14300, propertySlug: 'centro-plaza', units: '201, 202', sf: 2763, price: 1414656, capRate: 6.25, leaseTerm: 5, rent: 88416, nnn: 35919 }),
    deal({ id: 'cap-bawarchi-501', slug: 'bawarchi-indian-cuisine-unit-501', status: 'sold', tenant: 'Bawarchi Indian Cuisine', logo: logo('bawarchi-indian-cuisine'), photo: photo('bawarchi-indian-cuisine'), address: LEANDER_15901, propertySlug: 'pow-leander', unitLabel: '510', units: '510', sf: 5850, price: 3217455, capRate: 5.5, leaseTerm: 10, rent: 198900, nnn: 40950 }),
  ],
}

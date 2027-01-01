import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { MEDIA_BASE, withTransformedImages } from '../lib/images'
import { collapsePhases } from '../lib/phases'
import { withRetry } from '../lib/retry'
import { withCountedTotals } from '../lib/unitTotals'
import { useAuth } from './AuthContext'
import LogoLoader from '../components/LogoLoader'

/**
 * A property's name as the public site shows it: "Reagan Crossing Phase II"
 * reads as "Reagan Crossing". The phase is how the build is scheduled, not
 * what a buyer is shopping for, and the client asked for it off the site.
 *
 * Stripped here rather than in the CMS, because the database is shared with
 * the construction-management app, where the phase is exactly what tells two
 * stages of one development apart. It takes "Phase II", "Phase 2", and the
 * same in brackets or after a dash.
 */
const publicName = (name) =>
  typeof name === 'string'
    ? name
        .replace(/\s*[-–—,]?\s*\(?\bphase\s+(?:[ivxlc]+|\d+)\b\)?/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim() || name
    : name

// Fallback shape per section so a missing/not-yet-seeded row never crashes a
// component — every field a component reads is guaranteed to exist.
const DEFAULTS = {
  hero: {
    eyebrow: 'Prime Developer | Est. 2017',
    // Left as the client approved it. The homepage's own target terms are the
    // branded ones ("Prime Developers", "The Prime Developer Texas"), which an
    // H1 does not need to spell out, and the category terms are carried by the
    // paragraph below and by the sections underneath — where they can be said
    // truthfully rather than stuffed into the one line everybody reads first.
    heading: 'We build the *landmarks* of Texas',
    // The homepage's topical signal, and the one line on it that names what is
    // actually for sale. One clause per keyword cluster, each tied to the town
    // the inventory is really in: office warehouse condos (POW Lewisville),
    // flex space (POW Leander), retail (Centro Plaza) and one-acre commercial
    // lots (Rio Ranch, Liberty Hill).
    //
    // Cedar Park is deliberately gone, though the approved line named it and
    // the keyword list targets it four times. Nothing in the published
    // portfolio is in Cedar Park — Centro Plaza, the one retail property, has
    // `seo.geoPlacename: 'Leander'` and a Leander address. Naming a town the
    // inventory cannot back is the kind of geo claim that costs trust in a
    // listing, so it waits for a property there.
    paragraph:
      'Office warehouse condos in Lewisville. Flex space and retail in Leander. One-acre commercial lots in Liberty Hill. One team, start to finish — acquisition, design, and handover.',
    ctaLabel: 'View Properties',
    // The full list. It used to scroll to the three-property teaser below.
    ctaHref: '/properties',
    slides: [],
    // No SEO fields here. The homepage's title and description live in the
    // route table in lib/seo.js, because scripts/prerender.mjs and
    // scripts/seo-assets.mjs have to read the same values under plain node,
    // hours before any browser renders this section.
  },
  marquee: { logos: [] },
  about_home: {
    // Only `eyebrow` is read now (the kicker over the homepage logo wall). It
    // postdates the live row, so it carries its copy here — an empty default
    // would leave the kicker missing until someone opened the admin. The film
    // and stats this section once had went with components/About.jsx.
    eyebrow: 'Our Partners',
    heading: '',
    paragraph1: '',
    stats: [],
  },
  properties_home: {
    heading: '',
    unitsLabel: 'units',
    viewLabel: 'View property',
    brochureLabel: 'Download brochure',
  },
  brochure_modal: {
    eyebrow: 'Property brochure',
    // `{name}` is substituted with the property's own name at render time.
    heading: 'Receive {name} by email',
    paragraph: "Share your details and we'll send the brochure directly to your inbox.",
    namePlaceholder: 'Full name',
    emailPlaceholder: 'Email address',
    phonePlaceholder: 'Phone number',
    sendingLabel: 'Sending…',
    submitLabel: 'Email brochure',
    errorMessage: "We couldn't send the brochure. Please check your details and try again.",
    successHeading: 'Check your inbox',
    successBody: 'The {name} brochure has been sent to your email.',
    // Shown when the request was recorded but no brochure actually went
    // out — email not configured, no brochure on file, or the send failed.
    // Promising an inbox delivery that never happens is worse than saying
    // a person will follow up.
    receivedHeading: 'Request received',
    receivedBody: 'Thanks — our team will send the {name} brochure across shortly.',
    doneLabel: 'Done',
  },
  // The one property lifted out of the list into a panel of its own. Ships with
  // its copy so the section renders before anyone has touched the admin; blank
  // the heading there and the whole panel hides itself, which is how the client
  // switches the feature off between developments.
  featured_home: {
    eyebrow: 'Featured Property',
    // *asterisks* mark the saffron half — the property's own name.
    heading: 'Grow Your Business at\n*Centro Plaza*',
    subheading: 'Premium Commercial Spaces in a *Prime Location.*',
    paragraph:
      'Discover modern retail and office spaces designed for visibility, accessibility, and long-term business growth. Secure your space at Centro Plaza today.',
    ctaLabel: 'Explore Property',
    ctaHref: '/properties/centro-plaza',
    secondaryLabel: 'Schedule a Visit',
    secondaryHref: '/contact',
    image: '',
    imageAlt: '',
    // The carousel's cards — see featuredCards() in FeaturedProperty.jsx. The
    // live row predates the list and holds its one feature as the top-level
    // fields above, so this default is what it shows until the list is saved
    // from the admin. Card 1 repeats that feature; 2 and 3 are the CAP / NNN
    // listings from invest_page.propertyCap that resolve to live properties.
    //
    // No cap rates or yields in the copy, for the same reason `capRate` is
    // blank on those listings: it is a financial claim only the business can
    // make, and the invest page already promises ranges on request.
    cards: [
      {
        eyebrow: 'Featured Property',
        heading: 'Grow Your Business at\n*Centro Plaza*',
        subheading: 'Premium Commercial Spaces in a *Prime Location.*',
        paragraph:
          'Discover modern retail and office spaces designed for visibility, accessibility, and long-term business growth. Secure your space at Centro Plaza today.',
        ctaLabel: 'Explore Property',
        ctaHref: '/properties/centro-plaza',
        secondaryLabel: 'Schedule a Visit',
        secondaryHref: '/contact',
        propertySlug: 'centro-plaza',
        image: '',
        imageAlt: '',
      },
      {
        eyebrow: 'CAP / NNN Investment',
        heading: 'Office Assets Built for\n*CAP Rate* Entry',
        subheading: 'Landlord-style returns, *largely passive.*',
        paragraph:
          'Austin office properties structured specifically for CAP-rate investment, on triple-net leases that keep day-to-day involvement to a minimum. Current ranges are shared directly with qualified investors.',
        ctaLabel: 'Explore Property',
        ctaHref: '/properties/cap-rate-projects',
        secondaryLabel: 'Invest in CAP / NNN',
        secondaryHref: '/enterprise/invest#property-cap',
        propertySlug: 'cap-rate-projects',
        image: '',
        imageAlt: '',
      },
    ],
  },
  // Ships with its copy rather than waiting on a seed, for the same reason
  // about_home's eyebrow does: the live content row predates this key entirely, so
  // an empty default would hide the section until someone opened the admin.
  // The items carry `image` and `href` now rather than `icon` and `body`. The
  // section became four photographs with a name under each, so the icon name
  // has nothing to render and the body copy has nowhere to sit. Old rows still
  // merge cleanly — an `icon` the component no longer reads is simply ignored,
  // and a missing `image` falls back to a branded tile rather than a hole.
  services_home: {
    eyebrow: 'Our Services',
    heading: 'More Ways to Build, Grow & Invest',
    paragraph:
      'From transforming spaces to building partnerships and investment opportunities, we offer flexible ways to create long-term value together.',
    items: [
      { title: 'Interiors', image: '', href: '/enterprise/interiors' },
      { title: 'Collaborations', image: '', href: '/enterprise/collab' },
      { title: 'Franchise', image: '', href: '/enterprise/franchise' },
      { title: 'CAP/Invest', image: '', href: '/enterprise/invest' },
    ],
  },
  academy: {
    heading: 'Real estate, explained clearly.',
    paragraph: 'A practical guide to the terms you will hear while comparing properties, leases, and investment opportunities.',
    exploreLinkLabel: 'Explore the field guide',
    terms: [
      {
        slug: 'flex-space', term: 'Flex Space', category: 'Property types', videoUrl: '',
        shortDefinition: 'A property combining warehouse, showroom, office, or light-production space in one adaptable unit.',
        explanation: 'Flex space supports more than one business function under the same roof. The mix can change by tenant, making it useful for companies that need an office in front and storage, assembly, or distribution space behind it.',
        example: 'A contractor leases one unit with offices for the project team, a customer showroom, and warehouse space for equipment and materials.',
        whyItMatters: 'The office-to-warehouse mix affects rent, operating efficiency, loading access, and how easily the unit can adapt as the business changes.',
        related: 'parking-ratio, nnn-lease',
      },
      {
        slug: 'nnn-lease', term: 'NNN Lease', category: 'Leasing', videoUrl: '',
        shortDefinition: 'A triple-net lease where the tenant pays base rent plus its share of property taxes, insurance, and common-area expenses.',
        explanation: 'NNN refers to three expense categories commonly passed through to tenants: real-estate taxes, building insurance, and maintenance or common-area costs. The lease defines what is included and how the tenant share is calculated.',
        example: 'A suite is advertised at a base rent, with an additional estimated NNN charge per square foot covering the tenant’s allocated operating expenses.',
        whyItMatters: 'Base rent alone can understate total occupancy cost. Ask for the current estimate, historical expenses, reconciliation process, and any caps or exclusions.',
        related: 'flex-space, parking-ratio',
      },
      {
        slug: 'parking-ratio', term: 'Parking Ratio', category: 'Property metrics', videoUrl: '',
        shortDefinition: 'The number of parking spaces available relative to building area, commonly stated per 1,000 square feet.',
        explanation: 'A parking ratio of 4:1,000 means four spaces for every 1,000 square feet of building area. The useful ratio depends on property type, local requirements, employee density, customer traffic, and whether spaces are shared or reserved.',
        example: 'A 10,000-square-foot office with a 4:1,000 ratio is associated with approximately 40 spaces, subject to the lease and site plan.',
        whyItMatters: 'A space can fit the business physically but still fail operationally if employees, customers, or fleet vehicles cannot park reliably.',
        related: 'flex-space, nnn-lease',
      },
      {
        slug: 'cap-rate', term: 'CAP Rate', category: 'Investment', videoUrl: '',
        shortDefinition: 'The capitalization rate: a property’s net operating income divided by its price or value, expressed as a percentage.',
        explanation: 'CAP rate gives a quick, debt-free view of the yield a property produces relative to what it costs. It is calculated from net operating income, so it ignores financing and assumes current income continues.',
        example: 'A building bought for $2,000,000 that produces $130,000 a year in net operating income trades at a 6.5% CAP rate.',
        whyItMatters: 'It lets investors compare properties of different sizes on one scale. A higher rate usually means more income per dollar but can also signal more risk, a weaker location, or shorter leases.',
        related: 'net-operating-income, nnn-lease',
      },
      {
        slug: 'net-operating-income', term: 'Net Operating Income (NOI)', category: 'Investment', videoUrl: '',
        shortDefinition: 'A property’s annual income after operating expenses, before debt payments and income taxes.',
        explanation: 'NOI starts with all rent and other income, subtracts vacancy and the costs of running the property — taxes, insurance, maintenance, management — and leaves out mortgage payments, depreciation, and capital improvements.',
        example: 'A center collects $250,000 in rent and reimbursements and spends $90,000 to operate, leaving $160,000 of NOI.',
        whyItMatters: 'NOI drives value: it is the number a CAP rate is applied to, and the number lenders look at when sizing a loan.',
        related: 'cap-rate, cam-charges',
      },
      {
        slug: 'cam-charges', term: 'CAM Charges', category: 'Leasing', videoUrl: '',
        shortDefinition: 'Common-area maintenance: the tenant’s share of the cost of running shared parts of a property.',
        explanation: 'CAM typically covers landscaping, parking-lot upkeep, lighting, cleaning, snow or trash removal, and repairs to shared areas. Each tenant usually pays a pro-rata share based on the square footage it leases.',
        example: 'A tenant leasing 2,000 square feet in a 20,000-square-foot center pays 10% of the center’s annual CAM costs, billed monthly as an estimate and reconciled at year end.',
        whyItMatters: 'CAM can change year to year. Ask what is included, how management fees are charged, and whether increases are capped.',
        related: 'nnn-lease, pro-rata-share',
      },
      {
        slug: 'pro-rata-share', term: 'Pro-Rata Share', category: 'Leasing', videoUrl: '',
        shortDefinition: 'The percentage of a property’s shared costs a tenant pays, usually its leased area divided by the building’s total area.',
        explanation: 'Taxes, insurance, and common-area costs are divided among tenants by this percentage. The lease defines which area figures are used, which matters when part of a property is vacant or owned separately.',
        example: 'A 1,500-square-foot suite in a 15,000-square-foot building has a 10% pro-rata share.',
        whyItMatters: 'A small difference in the denominator changes every pass-through bill for the length of the lease.',
        related: 'cam-charges, nnn-lease',
      },
      {
        slug: 'tenant-improvement-allowance', term: 'Tenant Improvement Allowance', category: 'Leasing', videoUrl: '',
        shortDefinition: 'Money a landlord contributes toward building out a space for a tenant, often quoted per square foot.',
        explanation: 'A TI allowance pays for work such as walls, flooring, lighting, restrooms, and finishes. The lease spells out the amount, what it may be spent on, how it is paid out, and who manages the construction.',
        example: 'A landlord offers $20 per square foot on a 2,000-square-foot suite, giving the tenant up to $40,000 toward its build-out.',
        whyItMatters: 'Build-out can be one of the largest up-front costs of opening. A bigger allowance may come with higher rent or a longer term, so weigh the whole package.',
        related: 'shell-condition, base-rent',
      },
      {
        slug: 'shell-condition', term: 'Shell Condition', category: 'Property types', videoUrl: '',
        shortDefinition: 'A space delivered with its exterior structure and basic utilities but few or no interior finishes.',
        explanation: '“Cold” or “dark” shell usually means little more than walls, roof, and slab. “Warm” or “vanilla” shell usually adds items like HVAC, a restroom, lighting, and ready-to-finish walls. Exact definitions vary, so the lease should list what is included.',
        example: 'A restaurant leases a new retail unit in shell condition so it can install its own kitchen, plumbing layout, and finishes.',
        whyItMatters: 'The delivery condition decides how much the tenant must build — and spend — before opening.',
        related: 'tenant-improvement-allowance, flex-space',
      },
      {
        slug: 'base-rent', term: 'Base Rent', category: 'Leasing', videoUrl: '',
        shortDefinition: 'The fixed rent stated in a lease, before taxes, insurance, and shared operating costs are added.',
        explanation: 'Base rent is usually quoted per square foot per year and paid monthly. Many leases raise it on a set schedule, such as a fixed percentage each year.',
        example: 'A 1,200-square-foot suite at $24 per square foot per year has base rent of $28,800 a year, or $2,400 a month.',
        whyItMatters: 'It is only part of the monthly cost. Add the estimated NNN or CAM charges to see the full occupancy cost.',
        related: 'nnn-lease, cam-charges',
      },
      {
        slug: 'clear-height', term: 'Clear Height', category: 'Property metrics', videoUrl: '',
        shortDefinition: 'The usable height inside a building, from the floor to the lowest overhead obstruction.',
        explanation: 'Clear height is measured to whatever hangs lowest — beams, joists, lights, or sprinklers — not to the roof deck. It decides how high goods can be stacked and what equipment fits.',
        example: 'A flex unit with 18 feet of clear height can take taller pallet racking than one with 14 feet.',
        whyItMatters: 'For storage, assembly, or vehicle work, clear height can matter as much as floor area.',
        related: 'flex-space, grade-level-door',
      },
      {
        slug: 'grade-level-door', term: 'Grade-Level Door', category: 'Property metrics', videoUrl: '',
        shortDefinition: 'An overhead door at ground level, so vehicles and equipment can drive straight into a space.',
        explanation: 'Grade-level doors, also called drive-in doors, sit level with the parking lot. They differ from dock-high doors, which are raised to meet the bed of a truck trailer.',
        example: 'A landscaping company chooses a flex unit with a 12-by-14-foot grade-level door so its trucks can be loaded inside.',
        whyItMatters: 'The number, size, and type of doors decide what deliveries and vehicles a space can actually handle.',
        related: 'clear-height, flex-space',
      },
    ],
  },  // eyebrow/paragraph/features postdate the live row the same way services_home
  // does, so they carry their copy here; heading stays blank and comes from the
  // row, which has always had one.
  // `features` is no longer read — the section is a photographic mosaic now,
  // not a spec list. Left in the shape so an existing row carrying it still
  // merges without complaint.
  // The homepage unit finder (components/AvailableUnits.jsx). The units
  // themselves come from each property's Floor plans; only the copy lives here.
  units_home: {
    eyebrow: 'Our Units',
    heading: 'Find your *ideal* space',
    paragraph: 'Filter by size — every office warehouse, flex and retail unit across the portfolio, including the ones already let.',
  },
  gallery: {
    heading: 'Explore Our Properties',
    eyebrow: 'Curated Portfolio',
    paragraph:
      'Office warehouse condos, flex space, retail plazas and commercial lots across Central Texas and DFW — developed, owned and operated by one team.',
    ctaLabel: 'See more projects',
    features: [],
  },
  testimonials: {
    eyebrow: 'Testimonials',
    heading: 'Trusted by Property Owners & Investors',
    paragraph:
      'Real stories from the owners, tenants and investors who have built with Prime across Central Texas.',
    items: [],
  },
  // Still keyed `news_home` because the live row under that name already holds
  // this section's heading and paragraph, and renaming the key would strand
  // them. What the section shows has widened: journal posts merge with `items`,
  // which are social posts an admin has pointed at by URL.
  news_home: {
    heading: 'Latest from Prime',
    paragraph:
      'Site progress, leasing news and open days — from our journal and across our channels.',
    items: [],
    scrollLabel: 'Scroll to explore',
    // Distinct from `paragraph` above — this sits in the "follow strip" at the
    // bottom of the section, next to the social links, not under the heading.
    followText: 'Follow along for site progress, leasing news and open days.',
  },
  // No cta_home row exists yet, so this object is what the panel actually
  // renders — an empty `image` here meant the photo column never mounted and
  // the panel read as a bare slab of copy. Pointing it at a photo already in
  // storage is the same value the admin's uploader would write, so replacing it
  // from Content → Closing call to action → Panel image needs no code change.
  cta_home: {
    heading: 'Ready to Find Your Dream Property?',
    paragraph:
      "Whether you're looking for a luxury residence or a strategic investment opportunity, our team is here to guide you every step of the way.",
    ctaLabel: 'Get Started',
    ctaHref: '/contact',
    image: `${MEDIA_BASE}/images/site/property-1.png`,
  },
  // The real contact details, the same ones the client's previous site carried,
  // so the footer is right even when `/content` fails and these are all there
  // is. The stored row wins whenever it has the key.
  footer: {
    email: 'sales@theprimedeveloper.com',
    phone: '+1 512-761-8025',
    // TODO(client): the office address. The previous site gives only "Texas",
    // and a street we would have to guess at is worse than none.
    studio: '',
    // Structured postal parts, alongside `studio` rather than instead of it.
    // `studio` is the display line and an editor may reasonably want it short
    // ("East 6th Street, Austin"); schema.org wants the fields separately, and
    // a one-line string cannot be split back into them reliably. Any part left
    // blank is omitted from the emitted PostalAddress.
    addressStreet: '',
    addressLocality: '',
    addressRegion: '',
    addressPostalCode: '',
    addressCountry: 'US',
    // The registered entity. `copyrightLeft` is the display string and is
    // usually the trading name; this is the name a contract would carry, and
    // it is what the JSON-LD publishes as `legalName`.
    legalName: '',
    // Broker or agency licence, printed beside the Equal Housing mark. Blank
    // hides the whole line rather than printing an empty label.
    licenseLabel: '',
    licenseNumber: '',
    quickLinks: [],
    // The profiles linked from the client's previous site (theprimedeveloper.com).
    socials: [
      { label: 'Instagram', href: 'https://www.instagram.com/theprimedeveloper_official/' },
      { label: 'LinkedIn', href: 'https://www.linkedin.com/company/the-prime-developers/' },
      { label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61557388995595' },
      { label: 'YouTube', href: 'https://www.youtube.com/@theprimedeveloper6986' },
    ],
    // Rendered in the copyright bar, not as a fourth directory column: three
    // link columns beside the identity block is already the width budget, and
    // legal links are footnotes rather than navigation.
    legalLinks: [
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms of Use', href: '/terms' },
    ],
    copyrightLeft: '',
    copyrightRight: '',
    quickLinksHeading: 'Quick links',
    portfolioHeading: 'Portfolio',
    socialHeading: 'Social',
    allPropertiesLabel: 'All properties',
    // The property strip below the CTA panel. On a property page it heads
    // itself "Similar properties" — it has a listing to be similar to. These
    // two are what it says everywhere else, where it shows the head of the
    // portfolio instead.
    exploreEyebrow: 'The portfolio',
    exploreHeading: 'Properties worth a look',
    viewAllLabel: 'View all properties',
    backToTopLabel: 'Back to top',
  },
  navbar: {
    links: [],
    // Used at both the desktop and mobile nav's CTA button.
    enquireLabel: 'Enquire',
    whatsappMessage: "Hi, I'd like to join the Prime Developer WhatsApp group.",
    whatsappDialogHeading: 'Stay updated on WhatsApp',
    whatsappDialogParagraph:
      'Join the updates group for the latest property announcements, project updates, and news from Prime Developer. Prefer a private conversation? You can chat directly with our team.',
    whatsappJoinLabel: 'Join the updates group',
    whatsappChatLabel: 'Chat with our team',
  },
  // The map itself is decorative (Footer.jsx), keyed by city so a property's
  // address resolves to a marker. A city missing from this list silently gets
  // no marker at all, so it's seeded with every city currently in use.
  texas_map: {
    cities: [
      { name: 'Lewisville', lat: 33.0462, lon: -96.9942 },
      { name: 'Leander', lat: 30.5788, lon: -97.8531 },
      { name: 'Cedar Park', lat: 30.5052, lon: -97.8203 },
      { name: 'Liberty Hill', lat: 30.6649, lon: -97.9225 },
      { name: 'Austin', lat: 30.2672, lon: -97.7431 },
      { name: 'Georgetown', lat: 30.6333, lon: -97.6779 },
      { name: 'Round Rock', lat: 30.5083, lon: -97.6789 },
      { name: 'Pflugerville', lat: 30.4394, lon: -97.62 },
      { name: 'Hutto', lat: 30.5427, lon: -97.5467 },
      { name: 'Taylor', lat: 30.571, lon: -97.4092 },
      { name: 'Kyle', lat: 29.9891, lon: -97.8772 },
      { name: 'Buda', lat: 30.0855, lon: -97.8403 },
      { name: 'San Marcos', lat: 29.8833, lon: -97.9414 },
      { name: 'Frisco', lat: 33.1507, lon: -96.8236 },
      { name: 'Anna', lat: 33.3487, lon: -96.5486 },
      { name: 'Plano', lat: 33.0198, lon: -96.6989 },
      { name: 'McKinney', lat: 33.1972, lon: -96.6389 },
      { name: 'Denton', lat: 33.2148, lon: -97.1331 },
      { name: 'Dallas', lat: 32.7767, lon: -96.797 },
      { name: 'Fort Worth', lat: 32.7555, lon: -97.3308 },
      { name: 'Houston', lat: 29.7604, lon: -95.3698 },
      { name: 'San Antonio', lat: 29.4241, lon: -98.4936 },
      { name: 'Waco', lat: 31.5493, lon: -97.1467 },
    ],
  },
  about_page: {
    heroEyebrow: '',
    heroHeading: '',
    heroParagraph: '',
    heroImage: '',
    firmHeading: '',
    firmParagraph1: '',
    firmParagraph2: '',
    ctaLabel: 'Explore our properties',
    stats: [],
    principles: [],
    founders: [],
    foundersClosing: '',
    closingHeading: '',
    closingImage: '',
  },
  contact_page: {
    heroEyebrow: "We're here to help",
    heroHeading: "Let's Build Something Great Together",
    heroParagraph:
      'Have a property question, investment opportunity, or project in mind? Our team is ready to help you find the right path forward.',
    heroSubheading: 'Start a Conversation',
    email: 'sales@theprimedeveloper.com',
    phone: '+1 512-761-8025',
    location: 'Texas, United States',
    socials: [
      { label: 'WhatsApp', href: 'https://wa.me/15127618025' },
      { label: 'LinkedIn', href: 'https://www.linkedin.com/company/the-prime-developers/' },
      { label: 'Instagram', href: 'https://www.instagram.com/theprimedeveloper_official/' },
      { label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61557388995595' },
    ],
    formEyebrow: 'Send us a message',
    formHeading: "Tell Us What You're Looking For",
    formParagraph:
      'Have a question or opportunity to discuss? Send us a message and our team will get back to you.',
    mapEyebrow: 'Find us in Texas',
    mapHeading: "We're here to serve across Texas",
    mapParagraph: 'Serving investors, businesses and property owners across the Texas market.',
    mapQuery: 'Texas, USA',
  },
  // /faq, under the About menu. Ships with a full set of answers rather than an
  // empty list for the reason enterprise_page's copy does: no row exists yet, and
  // a page whose only content is its own heading is worse than one the client
  // edits down. Every answer here is drawn from what the site already states
  // elsewhere — the four practices, the leasing statuses, the brochure flow, the
  // investment disclaimer — so none of it is a new claim about the business.
  // Nothing here quotes a figure, a timescale or a fee: those are the client's to
  // give, and an invented one would be published as fact.
  faq_page: {
    heroEyebrow: 'Questions, answered',
    heroHeading: 'Your Texas property questions, *answered*',
    heroParagraph:
      'What people ask us most about leasing, buying and investing in Texas property — and about the ways to build with us. If yours is not here, the team will answer it directly.',
    searchPlaceholder: 'Search a question or a keyword',
    allLabel: 'All',
    emptyHeading: 'No matching questions yet.',
    emptyResetLabel: 'Clear search',
    // The crumb between "Home" and this page in the BreadcrumbList.
    breadcrumbLabel: 'FAQ',
    // Both override what the page would otherwise derive from the hero above.
    // Set here rather than left blank because the hero heading is written to be
    // read, and a title tag is written to be matched against a search.
    seoTitle: 'FAQ — Leasing, Buying and Investing in Texas Property',
    seoDescription:
      'Answers on leasing, buying and investing in Texas property — availability, tours, brochures, cap rates, land collaborations and franchise partnerships.',
    // Answer-first on purpose: the opening sentence has to stand on its own,
    // because that is the part a search result or an AI answer quotes. The
    // `[label](/path)` links are what make this page an internal hub rather
    // than a dead end — every answer hands the reader the page that covers it
    // in full.
    items: [
      {
        category: 'Working with us',
        question: 'What does The Prime Developer do?',
        answer:
          'We develop commercial and residential property across Texas, and carry each project through ourselves — acquisition, design, construction and handover. Four further practices sit alongside development: [interiors](/enterprise/interiors), [collaborations](/enterprise/collab), [franchise](/enterprise/franchise) and [investment](/enterprise/invest).',
      },
      {
        category: 'Working with us',
        question: 'Where in Texas does The Prime Developer build?',
        answer:
          'Across Texas, concentrated today in the Austin corridor — Cedar Park, Leander and Liberty Hill among them. [The properties page](/properties) is the live list, so if the market you are interested in is not on it, [ask us](/contact).',
      },
      {
        category: 'Working with us',
        question: 'Who will I be dealing with on a project?',
        answer:
          'The same team, from the first drawing to handover. Interiors are handled in-house too, so specification, procurement and snagging answer to one contract rather than three — and the detail you were shown is the detail you get. [More about the firm](/about).',
      },
      {
        category: 'Working with us',
        question: 'How do I contact The Prime Developer?',
        answer:
          'Use the enquiry form on [the contact page](/contact), email sales@theprimedeveloper.com, or call +1 512-761-8025. For anything quicker, the WhatsApp button in the header reaches the team directly.',
      },
      {
        category: 'Properties and leasing',
        question: 'Are your units for lease or for sale?',
        answer:
          'Both, depending on the property. Each listing carries its own leasing map, where every unit is marked available, leased, coming soon or sold. Tenanted buildings offered as income assets are listed separately under [CAP properties](/cap-properties), and everything else is on [the properties page](/properties).',
      },
      {
        category: 'Properties and leasing',
        question: 'How do I find out which units are available?',
        answer:
          'Open the property and use its leasing map — every unit has a page of its own with the floor plan, the size and its current status. The property information page alongside it carries the site plan, the full floor plan set and the rate sheets. Start from [the properties page](/properties).',
      },
      {
        category: 'Properties and leasing',
        question: 'Can I book a tour of a property?',
        answer:
          'Yes. Ask from [the contact page](/contact) or the enquiry panel on any property page, and tell us which building or unit you would like to see so the right person can meet you there.',
      },
      {
        category: 'Properties and leasing',
        question: 'How do I get a property brochure?',
        answer:
          'Every property page has a brochure request on it. Leave your details and the brochure is emailed to you; where one is not yet on file, a member of the team sends it across instead.',
      },
      {
        category: 'Investment',
        question: 'What investment opportunities do you offer?',
        answer:
          'Two: participation in our commercial and residential pipeline, and individual tenanted buildings sold as income assets. Each is presented with the whole picture — hold period, exit assumptions, and the risks set out beside the returns. See [invest](/enterprise/invest) and [CAP properties](/cap-properties).',
      },
      {
        category: 'Investment',
        question: 'What is a cap rate, and what is an NNN lease?',
        answer:
          "A cap rate is a property's annual net operating income as a percentage of its price. An NNN, or triple net, lease is one where the tenant pays taxes, insurance and maintenance on top of the rent. Both terms, and the rest of the vocabulary you will meet while comparing deals, are explained in plain language in [the field guide](/learn).",
      },
      {
        category: 'Investment',
        question: 'Is a return on investment guaranteed?',
        answer:
          'No. Real estate carries risk and no return is assured. Figures shown on the summary sheets are as published and are subject to change — take independent legal, tax and financial advice before investing.',
      },
      {
        category: 'Partnerships',
        question: 'I own land in Texas. Can we develop it together?',
        answer:
          'Yes — that is what [collaborations](/enterprise/collab) are for. You bring the land or the capital, we bring entitlement, design and delivery, structured as a genuine partnership with the terms agreed before a drawing is issued.',
      },
      {
        category: 'Partnerships',
        question: 'Can I operate a franchise under the Prime name?',
        answer:
          'Yes. [Franchise partners](/enterprise/franchise) take on our processes, supplier network and brand system in their own market, with hands-on onboarding and the standards that earned the name in the first place.',
      },
      {
        category: 'Partnerships',
        question: 'What do your interior design and fit-out services cover?',
        answer:
          'Bespoke interior design and fit-out, delivered by the same team that finishes the shell. Finishes are compared and priced per square foot on [the interiors pages](/enterprise/interiors), so you can see what a specification costs before committing to it.',
      },
    ],
    closingEyebrow: 'Still stuck?',
    closingHeading: 'Ask us the question that is *not* on this page',
    closingParagraph:
      'Tell us what you are trying to work out — a unit, a site, a partnership or a deal — and the person who can answer it will come back to you.',
    ctaLabel: 'Talk to us',
    ctaHref: '/contact',
    ctaSecondaryLabel: 'Explore the field guide',
    ctaSecondaryHref: '/learn',
  },
  // No enterprise_page row exists and every field here was blank, so /enterprise
  // rendered a single band containing nothing but its own CTA button: an empty
  // <h1> above three sections that each hide themselves on an empty array. The
  // copy ships here for the same reason services_home's and cta_home's does — a
  // default is what stands in for a row that was never seeded, and every field
  // is still overridden the moment someone saves the section in the admin.
  //
  // `stats` stays empty deliberately. That section hides itself on an empty
  // array, and the figures it asks for — projects delivered, square footage,
  // years active — are claims about the business that only the business can
  // make. Inventing plausible ones would put fabricated numbers on a public
  // page. Same for `heroImage`: the block is conditional, so an unset one costs
  // nothing, where picking a photograph is a content decision.
  enterprise_page: {
    heroEyebrow: 'Expertise',
    heroHeading: 'Four ways to build with Prime',
    heroParagraph:
      'Development is where we started, not where we stop. Interiors, collaborations, franchise and investment each open a different door into the same practice — the same teams, the same standards, and one line of accountability from first drawing to handover.',
    heroImage: '',
    ctaLabel: 'Talk to us',
    ctaHref: '/contact',
    capabilitiesHeading: 'What we do',
    capabilitiesSubheading: 'Each service has its own team, process and direct enquiry route.',
    practiceLabel: 'Our practice',
    capabilities: [
      {
        title: 'Interiors',
        image: '/images/expertise/interiors.webp',
        body: 'Bespoke interior design and fit-out, handled in-house. The team that delivers the shell finishes the space, so specification, procurement and snagging answer to one contract rather than three — and the detail you were shown is the detail you get.',
        href: '/enterprise/interiors',
      },
      {
        title: 'Collaborations',
        image: '/images/expertise/collaborations.webp',
        body: 'Joint development with landowners and partner developers. You bring the land or the capital; we bring entitlement, design and delivery, structured as a genuine partnership with terms agreed before a drawing is issued.',
        href: '/enterprise/collab',
      },
      {
        title: 'Franchise',
        image: '/images/expertise/franchise-bawarchi-leander.webp',
        body: 'Operate under the Prime name in your own market. Partners take on our processes, supplier network and brand system with hands-on onboarding, held to the standards that earned the name in the first place.',
        href: '/enterprise/franchise',
      },
      {
        title: 'CAP/Invest',
        image: '/images/expertise/invest-reagan-crossing.webp',
        body: 'Participate in our commercial and residential pipeline. Opportunities are presented with the whole picture — hold period, exit assumptions, and the risks set out beside the returns — so you can weigh them on the same terms we do.',
        href: '/enterprise/invest',
      },
    ],
    stats: [],
    closingHeading: 'Tell us which door you want to come through',
    closingLabel: 'Start a conversation',
    closingHref: '/contact',
  },
  // The Interiors catalog — /enterprise/interiors and its typology detail
  // pages. Ships with a handful of realistic seed options per tier, the same
  // way `academy` ships with 3 seed terms rather than a full glossary: enough
  // for the template to render correctly, with the rest added by the admin
  // once real photography and pricing exist.
  interiors_page: {
    heading: 'Interior finishes',
    paragraph:
      'Compare interior finishes and prices. Choose a style that works for your space.',
    options: [
      {
        slug: 'polished-concrete-warm-gray',
        tier: 'Basic',
        name: 'Polished Concrete — Warm Gray',
        category: 'Flooring',
        pricePerSqft: '4.50',
        thumbnail: '/images/expertise/interiors.webp',
        beforeImage: '',
        heroImage: '/images/expertise/interiors.webp',
        images: [],
        description:
          'A ground-and-sealed concrete slab finished to a warm gray tone. Durable, low-maintenance, and suited to retail and light-industrial units that see heavy foot or cart traffic.',
        videoUrl: '',
        specs: [
          { label: 'Material', value: 'Sealed polished concrete' },
          { label: 'Maintenance', value: 'Dust-mop and damp-mop; reseal every 3–5 years' },
        ],
      },
      {
        slug: 'painted-drywall-bright-white',
        tier: 'Basic',
        name: 'Painted Drywall — Bright White',
        category: 'Wall finish',
        pricePerSqft: '2.25',
        thumbnail: '/images/expertise/interiors.webp',
        beforeImage: '',
        heroImage: '/images/expertise/interiors.webp',
        images: [],
        description:
          'Taped, floated and painted drywall in a bright, neutral white. The standard base finish for a unit that will carry its own branding or signage.',
        videoUrl: '',
        specs: [
          { label: 'Material', value: 'Level-4 finish drywall, eggshell paint' },
          { label: 'Maintenance', value: 'Wipe-clean; touch-up paint as needed' },
        ],
      },
      {
        slug: 'luxury-vinyl-plank-natural-oak',
        tier: 'Mid-range',
        name: 'Luxury Vinyl Plank — Natural Oak',
        category: 'Flooring',
        pricePerSqft: '7.80',
        thumbnail: '/images/expertise/interiors.webp',
        beforeImage: '',
        heroImage: '/images/expertise/interiors.webp',
        images: [],
        description:
          'A wood-look waterproof vinyl plank in a natural oak tone. Warmer underfoot than concrete or tile, with the durability to suit office and showroom space.',
        videoUrl: '',
        specs: [
          { label: 'Material', value: 'Rigid-core luxury vinyl plank, 20 mil wear layer' },
          { label: 'Maintenance', value: 'Sweep and damp-mop; no refinishing required' },
        ],
      },
      {
        slug: 'acoustic-ceiling-standard-grid',
        tier: 'Mid-range',
        name: 'Suspended Acoustic Ceiling — Standard Grid',
        category: 'Ceiling',
        pricePerSqft: '5.20',
        thumbnail: '/images/expertise/interiors.webp',
        beforeImage: '',
        heroImage: '/images/expertise/interiors.webp',
        images: [],
        description:
          'A standard 2×2 suspended grid with acoustic tile, concealing mechanical and electrical runs while damping sound between adjoining suites.',
        videoUrl: '',
        specs: [
          { label: 'Material', value: '2×2 mineral-fiber acoustic tile, white grid' },
          { label: 'Maintenance', value: 'Replace individual tiles as needed' },
        ],
      },
      {
        slug: 'engineered-hardwood-walnut',
        tier: 'High-end',
        name: 'Engineered Hardwood — Wide Plank Walnut',
        category: 'Flooring',
        pricePerSqft: '16.75',
        thumbnail: '/images/expertise/interiors.webp',
        beforeImage: '',
        heroImage: '/images/expertise/interiors.webp',
        images: [],
        description:
          'Wide-plank engineered walnut with a low-sheen finish, for a flagship retail floor, private office, or reception area where the flooring itself is part of the brand.',
        videoUrl: '',
        specs: [
          { label: 'Material', value: 'Engineered walnut, 7.5" plank, matte finish' },
          { label: 'Maintenance', value: 'Sweep and dry-mop; avoid standing water' },
        ],
      },
      {
        slug: 'glass-storefront-partition',
        tier: 'High-end',
        name: 'Glass Storefront Partition System',
        category: 'Fixtures',
        pricePerSqft: '28.00',
        thumbnail: '/images/expertise/interiors.webp',
        beforeImage: '',
        heroImage: '/images/expertise/interiors.webp',
        images: [],
        description:
          "A full-height glass partition system with slim aluminum framing, opening a suite's interior to the storefront or common corridor without sacrificing a defined lease line.",
        videoUrl: '',
        specs: [
          { label: 'Material', value: 'Tempered glass, anodized aluminum frame' },
          { label: 'Maintenance', value: 'Standard glass cleaning' },
        ],
      },
    ],
  },
  // The finished-unit gallery ships empty rather than with example entries —
  // each entry is a factual claim about a specific real unit ("this space was
  // finished with these options"), which only the business can make. Same
  // reasoning as `enterprise_page.stats` above: an invented example here would
  // read as a real finished unit that does not exist.
  interiors_gallery: {
    heading: 'Finished spaces',
    entries: [],
  },
  franchise_page: {
    heroEyebrow: 'Franchise',
    heading: 'Bring your brand to Prime',
    paragraph:
      'Prime Developer welcomes established franchise concepts and first-time operators into its properties — retail, food & beverage, and service-based businesses that fit a high-traffic, mixed-use setting.',
    // Falls back to the same photograph the hub's own Franchise tile uses —
    // see `enterprise_page.capabilities` above — rather than an empty hero.
    heroImage: '/images/expertise/franchise-bawarchi-leander.webp',
    // Ships empty for the same reason `enterprise_page.stats` does — a listed
    // brand and property pairing is a factual claim only the business can
    // make. The admin adds real franchisees here as they sign.
    existingFranchisees: [],
    openToNew: {
      paragraph:
        'We work with operators at every stage — from a first location to an established regional brand — and support site selection, buildout coordination, and opening.',
      footprintRange: '800 – 3,500 SF',
      whyPartner: [
        'A portfolio of high-traffic retail and mixed-use developments across Texas',
        'Hands-on support through site selection, buildout, and opening',
        'A growing network of complementary tenants and brands',
      ],
    },
  },
  // Ships empty, and the section hides itself when `items` is empty (see
  // components/Testimonials.jsx). Deliberately not seeded with sample quotes:
  // an unseeded default renders on the live site exactly as though it were
  // real content, and invented endorsements on a property firm's own pages are
  // a compliance problem, not a placeholder. Add real ones from
  // Content → Franchise testimonials.
  franchise_testimonials: {
    eyebrow: 'Franchisee Testimonials',
    heading: 'Hear from our franchise partners',
    paragraph:
      'What it actually feels like to open and run a brand inside a Prime Developer property.',
    items: [],
  },
  // Empty for the same reason as above — add real quotes from
  // Content → Collab testimonials.
  collab_testimonials: {
    eyebrow: 'Partner Testimonials',
    heading: 'Hear from our operating partners',
    paragraph:
      'What it actually feels like to build and run a business alongside Prime Developer.',
    items: [],
  },
  collab_page: {
    heroEyebrow: 'Collab',
    heading: 'Own it together',
    paragraph:
      'Collab is not a landlord-tenant relationship. The Prime Developer co-owns and co-operates the business alongside a partner, sharing both the risk and the upside from day one.',
    heroImage: '/images/expertise/collaborations.webp',
    existingPartnerships: [],
    howItWorks: {
      contributesUs: 'Space, development capital, and delivery expertise — sourcing the site, funding the build-out, and managing construction.',
      contributesPartner: 'The concept, day-to-day operation, and brand — running the business the partnership is built around.',
      equitySplit:
        'Equity and decision-making are structured deal by deal, weighted to what each side contributes in capital, sweat equity, and ongoing operating responsibility.',
      idealPartner:
        'An operator with a proven concept or track record, a clear stage of growth, and the capital position to share meaningfully in the investment.',
    },
  },
  invest_page: {
    heroEyebrow: 'CAP/Invest',
    heading: 'Two ways to put capital to work',
    paragraph:
      'Planning-phase equity and stabilized property investment attract different investor profiles and different levels of risk. Each is explained on its own terms below.',
    heroImage: '/images/expertise/invest-reagan-crossing.webp',
    planningPhase: {
      description:
        "Entry during a property's planning or pre-development stage, at a lower cost basis, with the upside realized as the project moves through development and stabilizes.",
      entryCost: 'Lower cost basis than a stabilized asset — capital is deployed ahead of construction.',
      timeline: 'Multi-year horizon, tracking the project from entitlement through lease-up.',
      riskProfile: 'Higher risk than a stabilized property, offset by the greater upside of entering before value is built in.',
    },
    propertyCap: {
      description:
        'Entry into an already-stabilized, income-producing property, earning landlord-style returns through a triple-net (NNN) lease structure — tenants cover taxes, insurance, and maintenance.',
      capRateRange: 'Typical cap rates vary by asset and market; current ranges are shared directly with qualified investors.',
      leaseStructure: 'Triple-net (NNN) — tenants pay their share of property taxes, insurance, and common-area maintenance.',
      passiveIncomeNote: 'Largely passive: the lease structure keeps day-to-day operating involvement to a minimum.',
      // The deals themselves are no longer listed here: each CAP / NNN deal
      // is its own record in the `cap_listings` section (admin → CAP / NNN),
      // shipped from data/capListings.js. A stored `properties` array from
      // before that change is left in the row and simply no longer read.
    },
  },
  // Empty for the same reason as the other two — add real quotes from
  // Content → Invest testimonials.
  invest_testimonials: {
    eyebrow: 'Investor Testimonials',
    heading: 'Hear from our investors',
    paragraph: 'What it actually feels like to put capital to work alongside Prime Developer.',
    items: [],
  },
  // The live row predates every key below `heroParagraph`, so these ship as
  // defaults rather than waiting on a seed — same reason about_home's eyebrow and
  // services_home's copy do. `heroSlides` stays empty on purpose: the strip
  // falls back to the listings' own photographs, which is the right content
  // for a properties carousel and needs no upload.
  properties_page: {
    heroEyebrow: '',
    heroHeading: 'Explore Our Properties',
    heroParagraph:
      'Discover a curated collection of premium residential, retail, and commercial spaces across the heart of Texas.',
    ctaLabel: 'Browse Listings',
    ctaHref: '#collection',
    ctaSecondaryLabel: 'Schedule a Tour',
    ctaSecondaryHref: '/contact',
    heroSlides: [],
    curatedEyebrow: 'Featured Projects',
    curatedHeading: 'The Curated Collection',
    curatedParagraph:
      "Since 2017, Prime Developer has grown into one of Texas's most active real estate developers — owning and operating iconic commercial and residential properties in dynamic, fast-moving markets.",
  },
  news_page: { heroEyebrow: '', heroHeading: '', heroParagraph: '' },
  // Page-template chrome shared by every property's detail page — not the
  // per-property `detail.*` content, which has its own admin (PropertyEditPage).
  property_detail_page: {
    notFoundHeading: 'Property not found',
    notFoundBackLabel: '← Back to all properties',
    resourcesLabel: 'Resources',
    resourcesHeading: 'Everything on file',
    // The overview's button goes down the page to the site overview. A property
    // without one yet keeps the enquiry button instead.
    overviewSiteLabel: 'View site overview',
    overviewEnquireLabel: 'Enquire',
    highlightsEyebrow: 'Property Highlights',
    establishedSitesLabel: 'Established Sites',
    extFacadeLabel: 'Ext. Facade',
    neighborhoodsLabel: 'Nearby Areas',
    neighborhoodsHeading: 'Neighborhoods',
    videosLabel: 'Video',
    videosHeading: 'Videos',
    faqLabel: 'FAQ',
    // `{name}` is substituted at render time. Shown only for a property with
    // `detail.faqs`, which also drives its FAQPage markup.
    faqHeading: '{name} FAQs',
    closingLabel: 'Enquire',
    // `{name}` and `{soldPct}` are substituted at render time.
    closingHeading: 'Interested in {name}?',
    closingParagraph: 'Talk to our team about availability, pricing, and tours. ({soldPct}% currently reserved.)',
    closingCtaLabel: 'Enquire now',
  },
  // Shared chrome for the /properties/:slug/info template — independent of
  // which properties currently have an info set (see PropertyInfoPage.jsx).
  property_info_page: {
    listingsLabel: 'Links',
    elsewhereHeading: 'Listings and documents',
    enquiriesLabel: 'Enquiries',
    talkToTeamHeading: 'Talk to the team',
    emailLinkLabel: 'Email',
    legalDisclaimer:
      'Figures shown on the summary sheets are as published and are subject to change. Real estate investments carry risk and no return is assured; seek independent legal, tax and financial advice before investing.',
  },
}

const ContentContext = createContext(null)

export function ContentProvider({ children }) {
  const { session, loading: authLoading } = useAuth()
  const [content, setContent] = useState(null)
  const [properties, setProperties] = useState(null)
  const [news, setNews] = useState(null)
  const [error, setError] = useState(null)

  // The splash is a wait for `/content`, never a floor on it. It used to stay
  // up for at least 1.2s however fast the API answered, so every visitor paid
  // that on every first load. Now the page mounts the moment the content lands.
  //
  // `showSplash` is the one timer left, and it delays rather than extends: the
  // mark only appears if the wait passes 300ms. A warm API answers inside that,
  // and the visitor goes from the blank pre-paint straight to the page — no
  // logo flashing up and away, which was the flicker the old floor existed to
  // hide. A slower answer gets the splash, for as long as it takes and no longer.
  //
  // The page itself never mounts from DEFAULTS while the request is in flight:
  // doing so painted placeholder copy and an empty hero, then swapped the real
  // content in underneath the visitor once `/content` landed. It does mount
  // from them when the request fails — see `load` below.
  //
  // A timer rather than rAF, deliberately: rAF does not fire in a tab that is
  // not rendering, which would leave a backgrounded first visit without its
  // splash until it was focused (DESIGN.md §9).
  // Which of the optional lists failed after every retry: a page waiting on one
  // says so instead of waiting for ever (components/DataPending).
  const [failed, setFailed] = useState({})
  const [showSplash, setShowSplash] = useState(false)

  useEffect(() => {
    const delay = setTimeout(() => setShowSplash(true), 300)
    return () => clearTimeout(delay)
  }, [])

  // Signed-in admins read the admin endpoints, which include unpublished
  // drafts; everyone else reads the public ones, which don't. The admin list
  // would otherwise silently lose its drafts, leaving unpublished properties
  // uneditable.
  const isAdmin = Boolean(session)

  const load = useCallback(async () => {
    const prefix = isAdmin ? '/admin' : ''
    // Image URLs are pointed at the API's resizer here, at the one point
    // every image enters the app, rather than at each of the ~30 <img> sites.
    // The admin is deliberately excluded: it edits the stored URL, and handing
    // it a derived one would save the transformed URL back into the CMS.
    const transform = (data) => (isAdmin ? data : withTransformedImages(data))

    // `/content` is required: the shell waits on it. Properties and news are
    // optional for public routes, so a slow or failed secondary request cannot
    // blank the site. Admin routes still require all three datasets.
    const request = (promise, apply) => promise.then((data) => apply(transform(data)))
    const optional = (name, path, apply) => {
      if (isAdmin) return request(api.get(path), apply)
      return request(withRetry(() => api.get(path)), apply).then(
        () => setFailed((f) => ({ ...f, [name]: false })),
        (err) => {
          console.error(`Site ${name} failed to load:`, err)
          setFailed((f) => ({ ...f, [name]: true }))
        },
      )
    }

    // The same exclusion as the images, for the same reason: the admin edits
    // the stored name, and a shortened one would be saved back over it.
    //
    // `fullName` keeps the stored name, phase and all. lib/phases.js reads it to
    // tell Phase I from Phase II of one development — with only the shortened
    // name to go on, the two would be the same property.
    const publicProperties = (list) =>
      isAdmin || !Array.isArray(list)
        ? list
        : list.map((p) => ({ ...withCountedTotals(p), name: publicName(p.name), fullName: p.name }))

    return Promise.all([
      // Content has drafts too (unpublished CAP/NNN listings), so it follows the
      // same public/admin split as properties and news.
      //
      // When it fails, a visitor gets the site built from DEFAULTS — every
      // section has them — rather than a dead end reading "Couldn't load the
      // site" over a raw error message. The failure goes to the console.
      // Admins still get the error (below): the CMS editors are seeded from
      // this data, and editing the defaults as though they were the stored
      // content would save them over it.
      request(api.get(`${prefix}/content`), setContent).catch((err) => {
        if (isAdmin) throw err
        console.error('Site content failed to load — showing the built-in defaults.', err)
        setContent({})
      }),
      optional('properties', `${prefix}/properties`, (list) => setProperties(publicProperties(list))),
      optional('news', `${prefix}/news`, setNews),
    ])
  }, [isAdmin])

  useEffect(() => {
    // Wait for auth to resolve first. Loading as anonymous and then reloading
    // as admin would flash a draft-less list and double every request on the
    // one page that cares.
    if (authLoading) return
    setError(null)
    load().catch((err) => setError(err))
  }, [load, authLoading])

  const value = useMemo(() => {
    const getSection = (section) => ({ ...DEFAULTS[section], ...(content?.[section] ?? {}) })
    const categories = ['All', ...new Set((properties ?? []).map((p) => p.category))]
    return {
      // `/content` alone is what the shell needs — navbar, hero, footer. The
      // property and news lists feed sections further down, and every consumer
      // of them already renders nothing for an empty array, so holding the
      // whole page behind them bought a blank screen and nothing else.
      //
      // The admin still waits for all three: its lists are the entire point of
      // the screen, and flashing "no properties" at an editor mid-load reads as
      // data loss rather than as loading.
      ready: content !== null && (!isAdmin || (properties !== null && news !== null)),
      error,
      properties: properties ?? [],
      // The property list loads separately from `/content` and may arrive
      // after the page has mounted. A page that redirects when a slug isn't
      // found has to wait for this, or it bounces every deep link.
      propertiesLoaded: properties !== null,
      newsLoaded: news !== null,
      failed: { properties: properties === null && Boolean(failed.properties), news: news === null && Boolean(failed.news) },
      // One entry per development — see collapsePhases. For anything that
      // lists properties as cards, pins or options; `properties` stays the
      // full set of records for anything that looks one up by slug.
      listings: collapsePhases(properties ?? []),
      categories,
      getProperty: (slug) => (properties ?? []).find((p) => p.slug === slug),
      news: news ?? [],
      getNewsPost: (slug) => (news ?? []).find((p) => p.slug === slug),
      getSection,
      refetch: load,
    }
  }, [content, properties, news, error, failed, load, isAdmin])

  // Only ever an admin here: a visitor's failed load falls back to DEFAULTS in
  // `load`. The editors need the real data, so this stops short of them and
  // says why, with the error itself — the admin is who can act on it.
  if (error) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-void px-6 text-bone">
        <div role="alert" className="w-full max-w-md rounded-xl border border-red-400/40 bg-red-400/10 px-5 py-4">
          <p className="font-display text-lg">Couldn&apos;t load the site&apos;s content.</p>
          <p className="mt-1 break-words font-body text-sm text-bone/70">{error.message}</p>
          <p className="mt-3 font-body text-xs leading-relaxed text-bone/55">
            Editing is paused until it loads, so nothing is saved over the real content. Visitors get the built-in
            defaults if their copy fails too.
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null)
              load().catch((err) => setError(err))
            }}
            className="mt-4 min-h-10 cursor-pointer rounded-full border border-white/25 px-4 font-body text-sm text-bone hover:border-white/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (!value.ready) {
    // An empty frame on the page's own background until the splash is due —
    // the same thing the pre-paint script shows, so nothing changes on screen.
    return showSplash ? <LogoLoader /> : <div className="min-h-[100dvh] bg-void" aria-busy="true" />
  }

  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>
}

function useContentContext() {
  const ctx = useContext(ContentContext)
  if (!ctx) throw new Error('useContent* hooks must be used within <ContentProvider>')
  return ctx
}

// The unmerged defaults for one section, so the admin editor can tell an
// authored value from one that only ever came from this file. Without it the
// CMS persists whatever it was handed — defaults included — and the row then
// shadows this file forever. See ContentSectionPage's `save`.
export const sectionDefaults = (section) => DEFAULTS[section] ?? {}

/** Every section with built-in text, for scripts/content-defaults.mjs. */
export const SECTION_NAMES = Object.keys(DEFAULTS)

export const useSection = (section) => useContentContext().getSection(section)
export const useProperties = () => useContentContext().properties
export const usePropertiesLoaded = () => useContentContext().propertiesLoaded
export const useNewsLoaded = () => useContentContext().newsLoaded
export const useLoadFailed = (list) => useContentContext().failed[list]
export const useListings = () => useContentContext().listings
export const useCategories = () => useContentContext().categories
export const useProperty = (slug) => useContentContext().getProperty(slug)
export const useNews = () => useContentContext().news
export const useNewsPost = (slug) => useContentContext().getNewsPost(slug)
export const useAcademyTerms = () => useContentContext().getSection('academy').terms ?? []
export const useContentRefetch = () => useContentContext().refetch

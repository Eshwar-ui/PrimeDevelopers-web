// Load test for the public website: k6 run scripts/load-test.k6.js
//
//   BASE=https://theprimedeveloper.com k6 run scripts/load-test.k6.js
//
// Three scenarios, run together:
//   pages   - visitors browsing, all served by CloudFront. Like a browser,
//             each visitor downloads the JS and CSS bundles once (compressed)
//             and then reuses them; every page view after that is the page
//             HTML plus the data it loads. Ramps to VUS visitors (default 25).
//   api     - the data each page loads (/api/properties, /api/content, a
//             property, the news). CloudFront never caches /api/*, so every
//             one reaches the API server (a t3.micro it shares with the
//             tracker). A steady 1.5 requests/s (about 70 a minute on the busiest endpoint): the API allows 100 a minute
//             per IP per endpoint, and from one machine more than that only
//             measures the limiter. Real visitors come from many IPs.
//
// The machine running k6 is usually the bottleneck, not the site: an earlier
// run that re-downloaded the bundles on every view filled a 25 Mbit/s line
// and timed out locally while CloudFront logged no errors. Watch
// data_received; if it flattens at your line speed, lower VUS.
//
// The site's WAF blocks an IP that sends more than 3,000 requests in 5
// minutes (rule rate-all) with a CloudFront 403. So from one machine this
// test can measure at most ~9 requests/s; past that it only measures the
// WAF. The default VUS=25 stays under it (~1,400 requests in 3 minutes).
// Higher concurrency needs several source IPs (k6 cloud) or a temporary WAF
// allowlist for the test machine.
//
// Deliberately not load-tested: /api/img (the image resizer is CPU-heavy on
// the small server and limited to 120/min per IP), /api/leads and auth
// (these send email or lock accounts).

import http from 'k6/http'
import { check, group, sleep } from 'k6'
import { Counter, Rate } from 'k6/metrics'

const BASE = __ENV.BASE || 'https://theprimedeveloper.com'
const VUS = Number(__ENV.VUS || 25)
const HEADERS = { 'Accept-Encoding': 'br, gzip' }

const PAGES = [
  '/', '/properties', '/about', '/enterprise', '/enterprise/interiors', '/enterprise/franchise',
  '/enterprise/collab', '/enterprise/invest', '/news', '/learn', '/faq', '/contact', '/privacy', '/terms',
  '/cap-properties',
  '/properties/centro-plaza', '/properties/reagan-crossing', '/properties/reagan-crossing-phase-2',
  '/properties/pow-leander', '/properties/pow-lewisville', '/properties/pow-lewisville-phase-ii',
  '/properties/spur-plaza', '/properties/rio-ranch-1-acre-lots', '/properties/rio-ranch-commercial-lots',
]
const SLUGS = PAGES.filter((p) => p.startsWith('/properties/')).map((p) => p.split('/')[2])
const API = ['/api/properties', '/api/content', '/api/news', ...SLUGS.map((s) => `/api/properties/${s}`)]

const pick = (list) => list[Math.floor(Math.random() * list.length)]
const failed = new Rate('failed_requests')
const cacheHit = new Rate('cdn_cache_hit')
// Every non-200 by status (0 = no response: a timeout or a dropped connection).
const statuses = new Counter('non_200_responses')

export const options = {
  scenarios: {
    pages: {
      executor: 'ramping-vus',
      exec: 'pages',
      stages: [
        { duration: '30s', target: Math.ceil(VUS / 2) },
        { duration: '60s', target: VUS },
        { duration: '60s', target: VUS },
        { duration: '20s', target: 0 },
      ],
    },
    api: { executor: 'constant-arrival-rate', exec: 'api', rate: 3, timeUnit: '2s', duration: '170s', preAllocatedVUs: 6 },
  },
  thresholds: {
    'failed_requests': ['rate<0.01'],
    'non_200_responses{status:500}': ['count<1'],
    'non_200_responses{status:502}': ['count<1'],
    'non_200_responses{status:503}': ['count<1'],
    'http_req_duration{scenario:pages}': ['p(95)<800'],
    'http_req_duration{scenario:api}': ['p(95)<1000'],
  },
}

let bundles = null
function loadBundles() {
  const html = http.get(`${BASE}/`, { headers: HEADERS, tags: { name: 'bundle-discovery' } }).body || ''
  return [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
}

function record(res, name) {
  const ok = check(res, { [`${name} is 200`]: (r) => r.status === 200 })
  failed.add(!ok)
  if (!ok) statuses.add(1, { status: String(res.status), name })
  const xc = res.headers['X-Cache'] || res.headers['x-cache']
  if (xc) cacheHit.add(/^Hit|RefreshHit/i.test(xc))
  return ok
}

export function pages() {
  const path = pick(PAGES)
  group('page', () => {
    const res = http.get(`${BASE}${path}`, { headers: HEADERS, tags: { name: 'page' } })
    record(res, 'page')
    check(res, { 'page has the app root': (r) => String(r.body).includes('id="root"') })
    // First visit only: the browser keeps the hashed bundles after that.
    if (!bundles) {
      bundles = loadBundles()
      const assets = http.batch(bundles.map((a) => ['GET', `${BASE}${a}`, null, { headers: HEADERS, tags: { name: 'bundle' } }]))
      assets.forEach((r) => record(r, 'bundle'))
    }
  })
  // Reading the page before the next click.
  sleep(2 + Math.random() * 4)
}

export function api() {
  const res = http.get(`${BASE}${pick(API)}`, { headers: HEADERS, tags: { name: 'api' } })
  record(res, 'api')
  check(res, { 'api returns json': (r) => String(r.headers['Content-Type'] || '').includes('json') })
}

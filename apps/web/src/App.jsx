import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Routes, Route, Navigate, useLocation, useNavigationType, useParams } from 'react-router-dom'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useSmoothScroll, lenis } from './hooks/useSmoothScroll'
import { useRememberScroll, savedScroll } from './lib/scrollMemory'
import Navbar from './components/Navbar'
import Hero from './components/Hero'
import PartnerWall from './components/PartnerWall'

import FeaturedProperty from './components/FeaturedProperty'
import AvailableUnits from './components/AvailableUnits'
import Properties from './components/Properties'
import Services from './components/Services'
import AcademyTeaser from './components/AcademyTeaser'
import Gallery from './components/Gallery'
import Testimonials from './components/Testimonials'
import LatestUpdates from './components/LatestUpdates'
// CallToAction is no longer rendered: the closing panel moved into <Footer/>, so
// it runs on every route instead of the homepage alone. The component and its
// `cta_home` copy are both kept — the footer panel reads the same section, and
// deleting the file would take the photographic treatment with it.
import Footer from './components/Footer'
import Redirect, { transitionKey } from './components/Redirect'
import ErrorBoundary, { PageError } from './components/ErrorBoundary'
import { useHead } from './hooks/useHead'
import { staticHead } from './lib/seo'
import { websiteSchema } from './lib/structuredData'
import { BRAND_NAME, SITE_ORIGIN } from './lib/site'
import SplashIntro from './components/SplashIntro'
import SectionRevealController from './components/SectionRevealController'
import ImageFadeController from './components/ImageFadeController'
import PageMenu from './components/PageMenu'
import LandingParallaxChapter from './components/LandingParallaxChapter'
import { initSiteMotion } from './lib/siteMotion'

// The home page's sections stay eagerly imported above: they are what the
// overwhelming majority of visits render, and deferring them would only add a
// round trip to the one route that matters most.
//
// Everything below is split out. The admin panel is the reason — ~2,500 lines
// of CMS that shipped in the main bundle to every visitor who would never sign
// in. The secondary public pages follow the same logic: a chunk fetched on
// navigation costs a fraction of what carrying it on every first paint does.
const AboutPage = lazy(() => import('./pages/AboutPage'))
const EnterprisePage = lazy(() => import('./pages/EnterprisePage'))
const InteriorsPage = lazy(() => import('./pages/InteriorsPage'))
const InteriorsTypologyPage = lazy(() => import('./pages/InteriorsTypologyPage'))
const InteriorsGalleryPage = lazy(() => import('./pages/InteriorsGalleryPage'))
const FranchisePage = lazy(() => import('./pages/FranchisePage'))
const CollabPage = lazy(() => import('./pages/CollabPage'))
const InvestPage = lazy(() => import('./pages/InvestPage'))
const PropertiesPage = lazy(() => import('./pages/PropertiesPage'))
const PropertyDetailPage = lazy(() => import('./pages/PropertyDetailPage'))
const PropertyInfoPage = lazy(() => import('./pages/PropertyInfoPage'))
const PropertyGalleryPage = lazy(() => import('./pages/PropertyGalleryPage'))
const InvestmentPage = lazy(() => import('./pages/InvestmentPage'))
const UnitPage = lazy(() => import('./pages/UnitPage'))
const CapListingsPage = lazy(() => import('./pages/CapListingsPage'))
const CapListingPage = lazy(() => import('./pages/CapListingPage'))
const ContactPage = lazy(() => import('./pages/ContactPage'))
const NewsPage = lazy(() => import('./pages/NewsPage'))
const NewsPostPage = lazy(() => import('./pages/NewsPostPage'))
const LearnPage = lazy(() => import('./pages/LearnPage'))
const LearnTermPage = lazy(() => import('./pages/LearnTermPage'))
const FaqPage = lazy(() => import('./pages/FaqPage'))
// Linked from the footer's copyright bar, which renders on every route — so
// these two are reachable from everywhere and visited from almost nowhere.
// Exactly the shape a lazy chunk is for.
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'))
const TermsPage = lazy(() => import('./pages/TermsPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

const LoginPage = lazy(() => import('./admin/LoginPage'))
const AdminLayout = lazy(() => import('./admin/AdminLayout'))
const DashboardPage = lazy(() => import('./admin/DashboardPage'))
const PropertiesListPage = lazy(() => import('./admin/PropertiesListPage'))
const PropertyEditPage = lazy(() => import('./admin/PropertyEditPage'))
const ContentIndexPage = lazy(() => import('./admin/ContentIndexPage'))
const ContentSectionPage = lazy(() => import('./admin/ContentSectionPage'))
const LeadsPage = lazy(() => import('./admin/LeadsPage'))
const NewsListPage = lazy(() => import('./admin/NewsListPage'))
const NewsEditPage = lazy(() => import('./admin/NewsEditPage'))
const UnitsAdminPage = lazy(() => import('./admin/UnitsAdminPage'))
const CoversAdminPage = lazy(() => import('./admin/CoversAdminPage'))
const FeaturedAdminPage = lazy(() => import('./admin/FeaturedAdminPage'))
const FeaturedEditPage = lazy(() => import('./admin/FeaturedEditPage'))
const UnitEditPage = lazy(() => import('./admin/UnitEditPage'))
const CapAdminPage = lazy(() => import('./admin/CapAdminPage'))
const CapEditPage = lazy(() => import('./admin/CapEditPage'))
const SecurityPage = lazy(() => import('./admin/SecurityPage'))
const CapSettingsPage = lazy(() => import('./admin/CapSettingsPage'))

// RequireAuth is the gate in front of every admin route, so it is not lazy —
// splitting it would mean fetching a chunk to discover the visitor should be
// redirected to the login page.
import RequireAuth from './admin/RequireAuth'

// Deliberately not a spinner. A chunk on a warm connection lands in tens of
// milliseconds, and a spinner that appears and vanishes that fast reads as a
// flicker; a matching ground reads as the page still arriving.
//
// `bg-surface` rather than a fixed colour: the ground it has to match is now
// whichever theme the visitor is in, and a hardcoded dark panel would flash
// black across a light page.
//
// Tagged as a light band like any other section, because for the moment it is
// on screen it *is* the page. Without it the navbar spends the chunk download
// dressed for a dark ground it is no longer standing on.
//
// It also goes to the top as it mounts. It replaces the outgoing page the
// moment a new route's code has to be fetched, and the document shrinks to
// this one screen plus the footer — so a reader who was halfway down the old
// page had the browser clamp them to the bottom and stared at the footer
// until the chunk arrived (up to two seconds on a phone).
function RouteFallback() {
  useLayoutEffect(() => scrollToNow(0), [])
  return <div data-band="light" className="min-h-[100svh] bg-base" />
}

// The Suspense every route tree sits in, with an error boundary around it.
// Without one, a lazy chunk that never arrives — a flaky phone connection, or
// a deploy that replaced the file mid-visit — unmounts the whole app and
// leaves a blank document. `resetKey` clears the error when it changes, so on
// the public site following any link out of a failed page recovers.
function RouteBoundary({ name, resetKey, children }) {
  return (
    <ErrorBoundary name={name} resetKey={resetKey} fallback={<PageError />}>
      <Suspense fallback={<RouteFallback />}>{children}</Suspense>
    </ErrorBoundary>
  )
}

// The WebSite entity, on top of the title and description RouteHead has
// already given this route from the table in lib/seo. It names the site as a
// thing in its own right and points `publisher` at the Organization the footer
// emits on every route, so search engines read one company with a website
// rather than two unrelated entities that happen to share a domain.
//
// Only the homepage carries it: WebSite describes the site, and repeating it
// per route would be the same claim made fifteen times.
function Home() {
  // The route table is the single source for what this page says it is, so the
  // graph quotes it rather than restating the description a second time and
  // letting the two drift.
  const description = staticHead('/')?.description
  const jsonLd = useMemo(
    () => [websiteSchema({ origin: SITE_ORIGIN, name: BRAND_NAME, description })],
    [description],
  )
  useHead({ jsonLd })

  return (
    <div data-landing-page>
      <Hero />
      {/* The chapter's ground matches the section's darkest edge. The parallax
          shifts the section inside a clipped box, so whatever colour is set
          here is what shows at the seams — and the seam is the only thing
          limiting how far a chapter may travel.

          Roughly doubled from the values this page launched with, which were
          22-42px across a scroll pass of 1500-2500px. That is a differential of
          about 3%, and the eye reads nothing below roughly 15% as depth: the
          drift was running correctly and was simply invisible. Doubling is as
          far as this particular effect goes without the seam becoming the thing
          you notice. The parallax that actually reads on this page is inside
          the frames — see the gallery mosaic, where an oversized layer can
          travel several times further without ever showing an edge. */}
      <LandingParallaxChapter depth={56} className="bg-void">
        <PartnerWall />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={46}>
        <FeaturedProperty />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={50} overflowVisible>
        <AvailableUnits />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={54} overflowVisible>
        <Properties />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={84}>
        <Gallery />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={62}>
        <Services />
      </LandingParallaxChapter>
      {/* Neither of these two is in the comp either; both are kept by request
          and restyled to match. They sit after the design's own sections so the
          approved page reads end to end before the additions begin. */}
      <LandingParallaxChapter depth={50}>
        <AcademyTeaser />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={72}>
        <Testimonials />
      </LandingParallaxChapter>
      <LandingParallaxChapter depth={54}>
        <LatestUpdates />
      </LandingParallaxChapter>
    </div>
  )
}

// The route transition. Asymmetric on purpose: the outgoing page leaves quickly
// on an accelerating curve, as if it were being taken away, and the incoming one
// arrives slower on the decelerating curve the rest of the site eases with.
// Matching the two makes a swap feel like a cross-fade; splitting them gives it
// a direction.
const PAGE = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } },
  exit: { opacity: 0, y: -10, transition: { duration: 0.3, ease: [0.4, 0, 1, 1] } },
}

// Sends the document back to the top as the new page mounts, and re-measures
// the scroll triggers now that there is a page to measure. Mounted inside the
// keyed subtree rather than driven by a callback on the transition: under
// `mode="wait"` the new page only mounts once the old one has gone, so this
// already runs during the empty frame — no callback needed to find that moment,
// and nothing to go wrong if one never fires.
//
// The refresh used to hang off the transition's onAnimationComplete, which is
// exactly the callback that does not fire on a first load: AnimatePresence is
// given `initial={false}`, so the first page to mount never animates in and
// never reports completing. ScrollTrigger was therefore left holding whatever
// it measured while the route chunk was still arriving and the images had not
// reserved their boxes — positions that are wrong by the time the page settles,
// which leaves every `gsap.from(..., { opacity: 0 })` section stuck invisible.
// That is the blank page below a correct navbar, and why a second load fixed
// it: with everything cached the first measurement was already right.
//
// Back and Forward are the exception: they return to where the reader was on
// that entry (see lib/scrollMemory). The page is often still shorter than the
// saved position when it mounts — images and lazy sections have yet to
// reserve their height — so the jump is re-issued for a short window until
// the document is tall enough to hold it, and abandoned the moment the reader
// touches, wheels, clicks or presses a key.
//
// `force: true` because a scroll lock (an open menu or dialog) stops Lenis,
// and a stopped Lenis ignores scrollTo — the route would then open wherever
// the last page was left.
// Counted from the last time the page grew, so a refresh on a slow connection is
// still waiting when its list arrives.
const RESTORE_MS = 1500
const RESTORE_MAX_MS = 8000

function scrollToNow(y) {
  if (lenis.current) lenis.current.scrollTo(y, { immediate: true, force: true })
  else window.scrollTo(0, y)
}

function ScrollTop() {
  const { key } = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    const saved = navigationType === 'POP' ? savedScroll(key) : undefined
    scrollToNow(saved ?? 0)

    // Next frame, so the refresh reads a laid-out page rather than the one
    // being committed around it.
    const raf = requestAnimationFrame(() => ScrollTrigger.refresh())
    if (!saved) return () => cancelAnimationFrame(raf)

    let timer
    const started = performance.now()
    let grew = started
    let height = 0
    const stop = () => {
      clearTimeout(timer)
      for (const type of ['wheel', 'touchstart', 'keydown', 'mousedown']) window.removeEventListener(type, stop)
    }
    const settle = () => {
      const now = performance.now()
      const { scrollHeight } = document.documentElement
      if (scrollHeight !== height) grew = now
      height = scrollHeight
      // Before the content is in there is one short page that is not growing yet.
      const waiting = height < saved + window.innerHeight && now - started < RESTORE_MAX_MS
      if (Math.abs(window.scrollY - saved) <= 4 || (now - grew > RESTORE_MS && !waiting)) return stop()
      scrollToNow(saved)
      timer = setTimeout(settle, 120)
    }
    for (const type of ['wheel', 'touchstart', 'keydown', 'mousedown']) window.addEventListener(type, stop, { passive: true })
    timer = setTimeout(settle, 120)

    return () => {
      cancelAnimationFrame(raf)
      stop()
    }
    // Mount only: this subtree is keyed by pathname, so it remounts per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/**
 * Gives every fixed route its title, description, canonical and social card,
 * from the one table in lib/seo.
 *
 * Mounted once here rather than called in each of the sixteen pages, because
 * a page that forgets the call does not break — it quietly inherits the
 * generic head from index.html, which is the state this replaces and is
 * invisible from inside the app. One mounting point cannot be forgotten.
 *
 * It sits above <Routes>, so it survives the page transition rather than
 * being unmounted and remounted mid-crossfade.
 *
 * The dynamic routes — a property, a post, a glossary term — are not in the
 * table. They describe themselves from the record they loaded, once it arrives;
 * until then, and for the ones that only set a title, they still get their own
 * canonical here. Without it they kept the home page's, which index.html is built
 * with, and told Google they were copies of it.
 */
function RouteHead() {
  const { pathname } = useLocation()
  // A trailing slash is the same page to the router and a different key to
  // the table, so `/about/` would otherwise fall through to no head at all.
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  useHead(staticHead(path) ?? { path })
  return null
}

// Preserves any bookmark or external link to the old /projects and /blog
// paths from before the Properties/News rename, rather than letting them 404.
function RedirectSlug({ to }) {
  const { slug } = useParams()
  return <Redirect to={`${to}/${slug}`} />
}

function RedirectId({ to }) {
  const { id } = useParams()
  return <Navigate to={`${to}/${id}`} replace />
}

function PublicSite() {
  useSmoothScroll() // Lenis + GSAP ScrollTrigger, mounted once at the root
  // Photo unveil and press feedback on every public page (lib/siteMotion).
  // Mounted on <main>, which this component renders, so it is there by now.
  useEffect(() => initSiteMotion(document.querySelector('main')), [])
  useRememberScroll() // per-entry scroll positions for Back / Forward
  const location = useLocation()
  const reduced = useReducedMotion()
  const [sharedPropertyTransition, setSharedPropertyTransition] = useState(false)

  useEffect(() => {
    const handleSharedTransition = (event) => setSharedPropertyTransition(Boolean(event.detail))
    window.addEventListener('prime:property-transition', handleSharedTransition)
    return () => window.removeEventListener('prime:property-transition', handleSharedTransition)
  }, [])

  // `mode="wait"` is what makes this work rather than just decorate. It holds
  // the incoming page until the outgoing one is fully gone, which buys a moment
  // with nothing on screen — the only moment when the jump back to the top of
  // the document can happen unseen. Resetting the scroll on the pathname change
  // instead, as this used to, snaps the outgoing page upward while the visitor
  // is still looking at it.
  //
  // The cost is that mounting the new route waits on an animation. That is only
  // safe because the wait is bounded by a duration rather than by anything that
  // can fail to arrive — and because a tab that isn't rendering isn't being
  // looked at, so the pause resolves the moment it is.

  // Refreshed once the new page has both mounted and settled: ScrollTrigger
  // measures the document, and measuring it mid-transition records positions
  // that are about to change.
  const onArrived = () => ScrollTrigger.refresh()

  // And again when the things that change the document's height finally land.
  // A route mounting is not the end of the layout: images without intrinsic
  // dimensions still have to load and the brand faces still have to swap, and
  // each of those moves every trigger below it. Both are one-shot, both are
  // cheap, and between them they cover the window in which a first load can
  // measure a document that is still assembling itself.
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh()

    if (document.readyState !== 'complete') {
      window.addEventListener('load', refresh, { once: true })
    }
    document.fonts?.ready.then(refresh).catch(() => {})

    return () => window.removeEventListener('load', refresh)
  }, [])

  return (
    <>
      <Navbar />
      <SplashIntro />
      <SectionRevealController />
      <ImageFadeController />
      <PageMenu />
      {/* Holds the page open through the frame where neither route is mounted.
          Without it the footer flies up to meet the header and drops back. */}
      <main className="min-h-svh">
        {/* Suspense sits ABOVE AnimatePresence, and the order is load-bearing.
            Nested the other way the two deadlock: AnimatePresence mounts the
            incoming page, that page suspends immediately on its route chunk,
            React discards the mount, and `mode="wait"` never receives the
            signal that the swap finished — so the outgoing page stays on
            screen indefinitely while the URL says otherwise. Every code-split
            route became unreachable by clicking, though a hard load was fine,
            because a hard load never asks AnimatePresence to swap anything.

            The cost is that a route whose chunk is not yet cached shows the
            fallback instead of animating out — for both pages, since one
            Suspense now covers the whole crossfade. That is the right way
            round: the flash lasts one chunk download and only the first time
            a visitor opens that route, and the alternative is navigation that
            does not work at all.

            `mode` and `exit` both switch when a property listing hands off to
            its detail page: `sync` keeps the outgoing card mounted while the
            incoming hero fades in over it instead of waiting for an exit, and
            the zero-duration exit stops the card from also playing its own
            fade underneath. The explicit `location` on Routes is what makes
            `sync` show two different pages at all — read from context instead,
            both instances would resolve to the new URL and render the same
            page twice. */}
        <RouteHead />
        <RouteBoundary name="route" resetKey={location.pathname}>
          <AnimatePresence
            mode={sharedPropertyTransition ? 'sync' : 'wait'}
            initial={false}
            // To the top the instant the old page has gone, before the new
            // one mounts. In that gap <main> is one screen tall, so without
            // this the browser clamps the scroll to the footer, and the
            // reader watched the footer until the next page arrived. Back and
            // Forward still land where the reader was: ScrollTop restores
            // that position once the page mounts. Not under `sync`, where the
            // exit ends after the new page has already placed itself.
            onExitComplete={sharedPropertyTransition ? undefined : () => scrollToNow(0)}
          >
            <motion.div
              key={transitionKey(location)}
              initial={reduced ? false : PAGE.initial}
              animate={PAGE.animate}
              exit={
                sharedPropertyTransition
                  ? { opacity: 1, y: 0, transition: { duration: 0 } }
                  : reduced
                    ? { opacity: 0 }
                    : PAGE.exit
              }
              onAnimationComplete={onArrived}
            >
              <ScrollTop />
              <Routes location={location}>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/enterprise" element={<EnterprisePage />} />
                <Route path="/enterprise/interiors" element={<InteriorsPage />} />
                <Route path="/enterprise/interiors/gallery" element={<InteriorsGalleryPage />} />
                <Route path="/enterprise/interiors/:slug" element={<InteriorsTypologyPage />} />
                <Route path="/enterprise/franchise" element={<FranchisePage />} />
                <Route path="/enterprise/collab" element={<CollabPage />} />
                <Route path="/enterprise/invest" element={<InvestPage />} />
                <Route path="/properties" element={<PropertiesPage />} />
                <Route path="/properties/:slug" element={<PropertyDetailPage />} />
                {/* The media set behind a listing — site plan, floor plans, rate
                    sheets, photography. Keyed by slug so further properties can
                    be added to `data/centroPlazaInfo` without a new route; a
                    slug with no set redirects back to its listing. */}
                <Route path="/properties/:slug/info" element={<PropertyInfoPage />} />
                {/* Every photograph of a property — its own gallery plus each
                    unit's shoot, grouped by building — in one grid. */}
                <Route path="/properties/:slug/gallery" element={<PropertyGalleryPage />} />
                {/* One building as an asset — asking price, yield, lease terms
                    and the unit schedule. Slugged by building label rather than
                    index for the reason the `?building=` handler gives: an
                    index breaks the moment buildings are reordered, and these
                    are links brokers forward. */}
                <Route path="/properties/:slug/investment/:building" element={<InvestmentPage />} />
                {/* One unit on its own page — addressed by building and unit
                    label, slugged ("building-7/701"), never by index. */}
                <Route path="/properties/:slug/units/:building/:unit" element={<UnitPage />} />
                {/* CAP / NNN deals — one tenanted unit each, from the cap_listings
                    section. Their own path rather than under /properties/:slug,
                    because a deal is not a property and several sit at an
                    address the site has no property for. */}
                <Route path="/cap-properties" element={<CapListingsPage />} />
                <Route path="/cap-properties/:slug" element={<CapListingPage />} />
                <Route path="/news" element={<NewsPage />} />
                <Route path="/news/:slug" element={<NewsPostPage />} />
                <Route path="/learn" element={<LearnPage />} />
                <Route path="/learn/:slug" element={<LearnTermPage />} />
                <Route path="/faq" element={<FaqPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />

                {/* Legacy routes — pre-rename links keep working */}
                <Route path="/projects" element={<Redirect to="/properties" />} />
                <Route path="/projects/:slug" element={<RedirectSlug to="/properties" />} />
                <Route path="/blog" element={<Redirect to="/news" />} />
                <Route path="/blog/:slug" element={<RedirectSlug to="/news" />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </RouteBoundary>
      </main>
      <Footer />
    </>
  )
}

function App() {
  return (
    // The admin routes are all lazy, so they need a boundary above them. The
    // public site carries its own inside <main>, and reaching PublicSite means
    // this one never renders for a visitor. It catches too: anything that
    // escapes the public site's own boundary — the navbar, the footer — or an
    // admin page gets a reload prompt rather than a blank document.
    <RouteBoundary name="app">
      <Routes>
        <Route path="/admin/login" element={<LoginPage />} />
        <Route
          path="/admin"
          element={
            <RequireAuth>
              <AdminLayout />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="properties" element={<PropertiesListPage />} />
          <Route path="properties/:id" element={<PropertyEditPage />} />
          <Route path="content" element={<ContentIndexPage />} />
          <Route path="content/:section" element={<ContentSectionPage />} />
          <Route path="news" element={<NewsListPage />} />
          <Route path="news/:id" element={<NewsEditPage />} />
          <Route path="leads" element={<LeadsPage />} />
          <Route path="units" element={<UnitsAdminPage />} />
          <Route path="covers" element={<CoversAdminPage />} />
          <Route path="featured" element={<FeaturedAdminPage />} />
          <Route path="featured/:id" element={<FeaturedEditPage />} />
          <Route path="units/new" element={<UnitEditPage />} />
          <Route path="units/:propertyId/:building/:unit" element={<UnitEditPage />} />
          <Route path="security" element={<SecurityPage />} />
          <Route path="cap" element={<CapAdminPage />} />
          <Route path="cap/settings" element={<CapSettingsPage />} />
          <Route path="cap/:id" element={<CapEditPage />} />

          {/* Legacy admin routes — old bookmarks to the admin panel still land */}
          <Route path="projects" element={<Navigate to="/admin/properties" replace />} />
          <Route path="projects/:id" element={<RedirectId to="/admin/properties" />} />
          <Route path="blog" element={<Navigate to="/admin/news" replace />} />
          <Route path="blog/:id" element={<RedirectId to="/admin/news" />} />
        </Route>
        <Route path="/*" element={<PublicSite />} />
      </Routes>
    </RouteBoundary>
  )
}

export default App

# Premium visual identity

Implemented on `feature/coach-availability-brand`, on top of the existing coach availability and operating-hours work. Review PR #21 before merging; this change does not deploy production.

## Design and architecture

The homepage is an editorial sports destination: a full-bleed real court photograph with “BUILT FOR MORE.”, an asymmetric gym story, the existing interactive service selector, a new facility gallery, membership selection, published community content, a sliding partner strip and a midnight closing invitation. Existing service destinations, booking links and account-aware membership actions remain available.

The follow-up brand review restores digital gold **#C4AF49**, as specified on page 6 of `Brand Guideline Arena.pdf`. Public and operational logos use the supplied `public/brand/zawana-logo-square.png` unchanged: navy lion, orange-backed wordmark and EST.2022 underneath, matching the digital-use artwork on page 3. Public header artwork is 88px on desktop and 66px on mobile, with larger operational/authentication placements and no recoloring filter.

Second-floor rental choices, selected time slots and staff timetable floor identifiers use a separate accessible green palette. Other floors and booking/payment statuses retain their meanings. Animated SVG court-line geometry, a short photography arrival and service-image reveals add a restrained graphic signature; reduced-motion users receive the static composition. These are presentation-only changes with no new animation dependencies.

Login and the member sidebar retain the white-lion/yellow-title artwork (`/logo.png`) with its existing alpha channel and a transparent image background. Mobile login provides a navy brand-row surface for white artwork to remain legible. Public navigation, metadata and other roles retain the official navy/orange logo. `public-navigation.css` supplies one shared white navigation bar for Home, Achievements and Coaches, including responsive sizing, accessible active-link contrast and mobile-menu behavior. The favicon and Open Graph/Twitter preview metadata use the official navy/orange square logo. Social metadata is present in the initial HTML for link crawlers.

Staff Attendance Records has two inline dropdowns: a date-range panel anchored under its button and a native category selector. Neither opens a modal, backdrop or focus trap; Escape, cancel and outside click close the date panel. Date ranges use the existing authorized API's `from`/`to` parameters and support one day or multiple months. Records show weekday/date/time, sort newest first and paginate 20 rows at a time. Search, dates, categories and view changes reset paging; refresh clamps it to available results. Pagination applies to the already-authorized filtered result set in the browser; exports retain all filtered records rather than only the current page. Calendar navigation remains in Calendar; Records has no Today or previous/next-month actions. Member attendance and check-in/correction/permission contracts are preserved.

`src/index.css` owns the white/off-white, signature yellow and midnight navy tokens, semantic status colors, typography, spacing and radii. `src/styles/identity.css` supplies the shared operational language after the existing workspace and premium layers: white surfaces, dark navigation, yellow actions, restrained borders, compact controls, clear focus and modest dialog shadows. Existing role layouts consume the same styles; expressive marketing typography is scoped to `.photography-home`.

`src/components/home/photography.css` composes the public layout. `PhotographyHero.tsx`, `FacilityShowcase.tsx`, `ServiceDestinations.tsx` and `LandingSections.tsx` provide its primary sections. Existing real WebP facility assets and responsive variants are reused. The hero loads eagerly at high priority; other photographs load lazily with declared dimensions and responsive source sizes. No stock or generated facility images, invented achievements or testimonials were added.

The service selector keeps its keyboard navigation and selected state. Membership retains its existing API and authentication behavior. The partner strip slides continuously using a CSS transform, with the original four logos and destinations. Hover, keyboard focus and an explicit pause/resume control stop motion. Decorative duplicates are excluded from keyboard/screen-reader navigation; reduced-motion users receive a static grid. The store uses typographic art direction instead of a generic illustration. Existing one-time reveals and short CSS image/text transitions honor reduced-motion preferences; the homepage has no decorative WebGL renderer. The earlier branch work already removed the Three.js runtime dependencies.

The member community screen replaces placeholder stories with the existing read-only published-content endpoint, with loading, retry and empty states. Image URLs and outbound registration URLs use the existing shared public-content helpers. Booking, payments, authentication, role permissions, backend APIs and database behavior are unchanged by this visual commit.

The manifest, HTML theme color and static offline page match midnight navy. PWA cache policy, installation, offline operation guards and coordinated updates are unchanged.

## Changed-file groups

- Shared identity: `src/index.css`, `src/main.tsx`, `src/styles/{identity,premium,workspace,editorial}.css`.
- Homepage composition: `src/pages/Home.tsx`, `src/components/home/{PhotographyHero,FacilityShowcase,PartnersCarousel,CommunitySection,MembershipExperience,LandingSections}.tsx`, homepage styles and `ServiceDestinations.tsx`.
- Operational styling: existing calendar, court desk, booking history/review, reschedule, badminton, admin, notification, membership, user management and PWA CSS consume the centralized palette.
- Authentic content: `src/pages/Community.tsx`.
- Installed appearance: `index.html`, `vite.config.ts`, `public/offline.html`.
- Responsive regression expectations: `scripts/test-responsive-browser.mjs`.

## Verification recorded 10 December 2026

- Production frontend build including TypeScript project checks passed.
- All eight configured lint domains passed.
- Responsive browser sweep passed 22 viewport sizes from 320px through desktop and landscape, plus low-power, reduced-motion, orientation changes, service selection, mobile menu, footer and image loading checks.
- Coach availability browser journey passed: multi-slot blocking, protected member availability, removal, full-day off-duty, Today activity and responsive views.
- Stabilization browser journey passed: safe authentication failures, duplicate sign-in prevention, owned coach decisions, admin deep links, role isolation, expired-session cleanup and reconnection.
- Admin refund browser journey passed: amount limits, required notes and online references, partial/full closure, review without mutation, failed-request value retention, duplicate-submit prevention, audited records and selected bulk retry across 1440/768/390/320 layouts.
- Brand refinement: member booking and admin court selection journeys passed, including real fixture booking persistence, cross-floor/date selection, mobile layout and reduced-motion interactions. Desktop/mobile logo source, larger dimensions and absence of recoloring were visually checked.
- Navigation/content checks compare homepage, Achievements and Coaches navigation at desktop/mobile sizes and verify menu routing, article publication/privacy, favicon and social preview metadata. The attendance regression journey exercises real fixture check-ins/corrections, read-only staff roles, date/category filters, cross-month records, invalid ranges, 20-row pagination, filter resets and refresh clamping; it checks unchanged package balances and financial records.
- Content browser journey passed publication/visibility, authorization, anonymous article browsing, filters/search, navigation and loading/error/empty states.
- Production PWA two-release browser suite passed, including offline security and coordinated application updates.
- Desktop homepage sections were visually reviewed using local browser screenshots. Tests use isolated fixture databases; no production customer records were changed.

Local screenshots are in ignored `artifacts/premium-home`, `artifacts/premium-coach`, `artifacts/premium-review` and `artifacts/pwa`. GitHub CI is recorded separately on PR #21. The previously disabled stabilization-browser CI job remains disabled; its journey was run locally.

## Review limits and release

Automated browser checks use desktop Chromium with responsive viewports. Physical Android/iOS installation, Safari rendering, assistive-technology review and real payment-provider transactions still need acceptance testing on staging. Shared styling covers Doctor and other role layouts, but this visual change does not claim an exhaustive physical-device or every-screen manual audit. The development notice remains present as configured in the existing app.

Run the existing build and deployment pipeline after approval; no new package or environment configuration is required for this visual change. The broader branch includes backend availability/hours migrations: follow `docs/coach-availability-brand.md` when releasing the entire PR. Confirm routes, representative role dashboards, mobile calendar/form layouts and prompted PWA updates on staging before production approval.

To roll back only the visual redesign, revert its commit and build a fresh release through the existing pipeline. Existing installed clients receive it through the normal safe update prompt. No database reversal or service-worker unregister is needed for this visual commit. To roll back the entire PR, follow the separate availability migration and PWA rollback instructions; do not delete customer availability records.

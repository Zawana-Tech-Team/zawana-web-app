# Website implementation and verification

Implemented 15 December 2026. These changes are local workspace changes; no deployment or publication was performed.

## Routes and entry points

- `/`: existing arena homepage preserved, with a new screenshot-based web/mobile app section at `#apps`.
- `/apps` and `/apps/web`: web-app landing page, with member sign-in link and actual dashboard preview.
- `/apps/mobile`: mobile-app landing page, with a layered set of actual court-booking/package screenshots and “Coming soon” status. The user confirmed that the app is unpublished. No store link, download action, release date, testimonial, rating or adoption statistic was fabricated.
- `/privacy` and `/terms`: public, responsive document pages with a contents index, cross-links, draft banner and highlighted placeholders. The source is the corresponding Markdown file in this folder, imported as plain text and rendered without raw HTML.
- `/privacy-policy` and `/terms-and-conditions`: redirects to the canonical legal pages.
- Public navigation and the homepage footer link to the app showcase. Public footers include Privacy Policy and Terms of Service links.

The existing testing/development notices remain in place. The landing copy explicitly distinguishes a testing website from a published service. The mobile source tree was inspected and existing screenshots reused; no sibling mobile source or native API was edited.

## Screenshot provenance

### Web

`public/apps/web-dashboard.webp` is a fresh browser capture of the actual web `/member` dashboard. The additional `web-courts.webp`, `web-packages.webp`, `web-attendance.webp` and `web-private-course.webp` assets capture the real court-selection, package-store, member attendance and member private-course screens. `scripts/capture-app-showcase.mjs` supplies synthetic API responses and a development-module auth-mode override in the browser only. It uses “Demo Member,” a demonstration coach, an `example.invalid` email and demonstration booking/package/attendance records. Capture time is fixed to 15 December 2026 for reproducibility. It does not sign into a real account, write to a database, or alter application source. The development banner is retained in the captured app. Reproduce with a local Vite dev server and `node scripts/capture-app-showcase.mjs`; `APP_SHOWCASE_URL` can select the dev origin.

### Mobile

`public/apps/mobile-courts.webp` is a WebP conversion of the existing sibling artifact `../zawana-mobile-app/artifacts/member-premium/booking-regression/rental-floor.png`. It shows the mobile floor-selection interface and contains no displayed customer names, emails, phone numbers or financial identifiers. No generated/mock interface was substituted for the screenshot. It is a development preview and may differ from the eventual release.

Additional mobile screenshots are converted from these sibling artifacts:

| Public asset | Source under `../zawana-mobile-app/artifacts/` |
| --- | --- |
| `mobile-times.webp` | `member-premium/booking-regression/rental-time.png` |
| `mobile-court-plan.webp` | `private-course-premium/court-390.png` |
| `mobile-packages.webp` | `membership/premium/active-390.png` |
| `mobile-attendance.webp` | `member-premium/booking-regression/attendance-calendar.png` |
| `mobile-private-course.webp` | `private-course-premium/review-390.png` |
| `mobile-check-in.webp` | `membership/android/check-in.png` |

The original screenshots were inspected before use. All 12 public preview assets total approximately 400 KB. They show development/demo data; the UI includes a disclosure that preview designs and prices can differ at release. New layouts provide descriptive alt text, image dimensions, lazy loading for homepage previews, direct links, responsive layouts and reduced-motion handling. Device frames use CSS. The app pages include four selectable feature previews combining the real web and mobile screenshots: court booking, private courses, packages and Every visit, in that order. The former text-only cross-platform panel is now a three-phone mobile showcase (or a larger web preview on the mobile landing page). The homepage also layers multiple actual app screenshots.

The app pages share the homepage’s bold editorial sans-serif type, midnight navy, white and signature yellow, with a navy gradient, subtle blue and yellow glows, and abstract rings behind the app previews. All public advertising previews are member-facing; the former coach-portal preview assets have been removed. A playable user-to-coach / coach-to-user diagram illustrates requesting a private course, receiving a decision, and following payment/confirmation steps. Six member benefit highlights cover booking views, notifications, dependent packages, payment records, language choice and session balances.

Motion includes the request/response diagram, a user-controlled play/pause walkthrough, animated selection underline, feature crossfades, scroll-triggered text/device entrances and drawn court-line graphics. Entrances run once and respect reduced-motion preferences. Feature selection is user-controlled, with native buttons and pressed-state semantics; there is no automatic carousel or indefinite animation.

## Validation

- `npm run build`: TypeScript and production Vite/PWA builds pass. Vite reports the existing mixed static/dynamic import warning for `src/api.ts`; the build succeeds.
- Scoped ESLint passed for the new and edited React components using `eslint.application.config.mjs`.
- `node scripts/test-legal-apps-browser.mjs`: production preview browser checks cover `/`, `/apps/web`, `/apps/mobile`, `/privacy` and `/terms` at 320, 390, 768, 1100 and 1440 pixels: 25 page/viewport cases, plus 40 feature selections with image decoding, request/response step checks, assertions against staff-portal previews, and keyboard-driven feature selection and play/pause checks with motion enabled. The checks verify no horizontal overflow, one main heading, functioning screenshot assets, footer links, no invented store links, legal heading anchors, all legal paragraphs matching their Markdown source, highlighted placeholders, platform navigation and route aliases, screenshot/text separation, and no browser runtime exceptions.
- Browser API fixtures are synthetic/read-only. These checks do not prove production APIs, vendor configuration, real purchases, native device behavior or legal compliance.
- All source references in `EVIDENCE.md` were checked to resolve to existing files and line numbers. That check verifies link integrity; individual findings also rely on source inspection, not merely file existence.

`legal/previews/verification.json` records the browser results. Desktop and phone images in `legal/previews/` show the app landings, legal pages and homepage app section. Section-only homepage captures hide the fixed development banner and focused skip link for the image crop; neither element was removed from the actual website. Full page/viewport captures retain the development notice. Browser checks acknowledge the existing testing dialog using its normal button.

## Review still required

Complete the legal placeholders and open questions, resolve the missing deletion integration and other material findings in the evidence inventory, and obtain qualified legal review before treating these pages as final policies. Actual deployment configuration and data practices remain outside this source review.

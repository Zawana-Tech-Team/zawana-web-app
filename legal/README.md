# ZAWANA legal review pack

Repository review date: 15 December 2026; account-removal and preview updates reviewed 16 December 2026 (Asia/Yangon).

This folder contains the three requested stages for both the web application and the sibling `../zawana-mobile-app` application:

1. [Evidence inventory](./EVIDENCE.md): product, commercial, data, security, integrations, controls, and implementation limitations, with repository line references.
2. [Questions and publication checklist](./OPEN-QUESTIONS.md): facts and decisions that source code cannot establish.
3. [Terms of Service](./TERMS-OF-SERVICE.md) and [Privacy Policy](./PRIVACY-POLICY.md): review drafts rendered directly by the website at `/terms` and `/privacy`.

The drafts are structured for publication after the placeholders are completed and the findings below are resolved. They are not approved legal advice. Do not describe them as final, compliant, or attorney approved. The website clearly identifies them as review drafts while placeholders remain.

The user's confirmation on 15 December 2026 was “yes good,” without supplying a registered operator, legal contacts, age threshold, jurisdiction, retention periods, or liability terms. Those items remain unconfirmed. The user separately confirmed that the mobile application has not been published; the landing page therefore says “Coming soon” and supplies no invented store links.

## Material findings before launch

- The website displays a testing notice saying online submissions are not processed. Backend mutations are nevertheless implemented; the notice is not a technical write barrier. Reconcile actual operations, availability, marketing, and launch terms before accepting live transactions.
- Payments are manual or simulated. The former KPay checkout is retired. Simulated “paid” records do not establish that money moved.
- The local phase 3 implementation supplies mobile profile/identity-removal endpoints and administrator recovery for pending provider cleanup. Historical records remain linked to a redacted account anchor; uploaded files are not automatically purged. Verify real provider/native behavior and operational cleanup handling before promising complete erasure. Existing administrator soft deletion is a separate operation that retains the profile.
- Profile and other uploaded image paths are served statically without an authentication guard. Do not promise that profile images are private.
- No operational retention schedule, production data residency, complete hosting/vendor list, or child-account/guardian process can be verified from the repositories.
- Public links to legal pages do not create a versioned acceptance record. Neither current signup flow supplies evidence of a legal checkbox/version acceptance system.

## Website and screenshot implementation

The homepage app section links to `/apps/web` and `/apps/mobile`. `/apps` also opens the showcase. Public legal routes have direct-load support through the existing SPA deployment convention. The Terms and Privacy pages render the Markdown files in this folder, so there is one source to edit; reviewer notes are deliberately visible in this review build.

Screenshot origins, demo data, and verification results are recorded in [IMPLEMENTATION.md](./IMPLEMENTATION.md). No sibling mobile source files need modification to build this website.

## Research boundary

Code is the evidence for product behavior; third-party contracts and legislation have not been incorporated as facts about this operator. General drafting checks consulted [FTC privacy guidance](https://www.ftc.gov/business-guidance/privacy-security) and [FTC data-security/retention guidance](https://www.ftc.gov/business-guidance/resources/protecting-personal-information-guide-business). These explain why privacy promises and retention claims need verification; citing them does not establish US-law applicability to ZAWANA. A qualified attorney should determine applicable Myanmar and any other relevant laws, consumer protections, health/children's-data rules, and enforceability before publication.

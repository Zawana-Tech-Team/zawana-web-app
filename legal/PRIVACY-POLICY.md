# Privacy Policy

Review draft • Effective date: [EFFECTIVE DATE]

This policy describes the personal information handled by the ZAWANA website, mobile application and associated service-administration tools operated by [REGISTERED LEGAL ENTITY], at [LEGAL POSTAL ADDRESS] (“ZAWANA,” “we,” “us”). Questions and requests should be directed to [PRIVACY CONTACT EMAIL]. Bracketed details remain unconfirmed and must be completed before publication.

## 1. Scope

The digital service includes accounts, court bookings, coaching requests, packages, gym training and check-ins, attendance, notifications and payment histories. Authorized staff also administer customer records, clinic appointments, cafe and retail orders, public content and financial records. This policy covers those digital records; [CONFIRM WHETHER AND HOW OTHER OFFLINE RECORDS, CLINICAL SYSTEMS OR FACILITY DATA ARE COVERED].

The website currently displays a testing notice and the mobile app has not yet been published. Testing does not mean that information is anonymous or that no records are stored: account and backend data workflows exist. Member-facing Classes, Revive, Store and Training screens are labelled previews; their sample selections, drafts or completion marks do not submit live reservations, orders or training updates.

## 2. Information we handle

- Account and contact details: name, email address, phone number, optional profile picture, account identifier, role, verification status, account status and login information. These can come from you, an identity provider, or authorized staff creating/managing your record.
- Sign-in and security information: provider identifiers and verification proofs, password credentials processed during authentication, password hashes where database authentication is used, phone verification challenges, pending registration details, session/refresh-token hashes, authentication method, security events and abuse-prevention counters. IP addresses are used for authentication rate limiting; the corresponding counter key is hashed. Staff package-security audit records also store the request IP address with the actor, action and outcome.
- Booking and participation information: selected service, court, date/time, coach, notes, participants, requests and responses, cancellation/change history, package validity and session balance, attendance, check-in timestamps and QR redemption records.
- Other participants' details: beneficiary names and purchaser links, and student/desk customer names, phone numbers, classes, packages and attendance when supplied by you or staff. A beneficiary record does not itself create a sign-in account.
- Orders and financial records: customer and order items, venue delivery/collection details, prices, discounts, taxes, manual payment method/reference, transaction status, refund amounts/references/reasons, and relevant staff actions. The current payment flow is manual or simulated; it does not collect payment-card numbers or card security codes through an integrated card gateway.
- Appointment information: patient and practitioner identifiers/names, appointment type, date/time, status, payment status and notes entered in the appointment administration tools. Notes or service type may reveal health information. The member Revive preview form currently keeps its submissions in local application state rather than creating these backend appointments.
- Notifications and preferences: message content, destination, account/audience, read state, delivery status and attempts, language and sound preferences. When device alerts are enabled, we handle browser push endpoints/keys or native installation identifiers, Expo push tokens, platform, language/sound settings and account/session bindings.
- Technical information: request identifiers, routes, methods, error/status diagnostics, security-limit counters and connection information needed to serve the applications. [CONFIRM PRODUCTION ACCESS LOG FIELDS, OTHER OPERATIONAL TELEMETRY AND RETENTION.]

Information you enter into local forms may remain in application memory until the state is reset or the page/app session ends. Selected profile photos are uploaded when you save or complete the relevant account action. Do not put unnecessary sensitive information in free-text notes or uploaded images.

## 3. Why information is used

We use information to create and verify accounts; maintain sign-in and role access; provide schedules, bookings, coaching, packages, attendance and check-in; administer the relevant orders and appointments; record and reconcile payments/refunds; display operational notifications; save preferences; prevent misuse; investigate errors and resolve booking or financial discrepancies. Authorized administrators can view internal totals such as membership counts, bookings and revenue derived from service records.

If law requires a particular legal basis or additional conditions for health or children's information, [CONFIRM APPLICABLE BASES, CONDITIONS AND REQUIRED NOTICES]. Device permissions for camera, photos or alerts do not establish consent to every other data practice.

## 4. Who receives information

Relevant staff, administrators, assigned coaches and practitioners can access records through the roles and workflows assigned to them. For example, coaches use assigned customer/training information; clinic personnel use appointment records; front-office and finance personnel handle the relevant service/payment records.

When Firebase authentication or Google/Apple sign-in is used, the identity service/provider processes the credentials, identifiers and verification information needed for that method. Available providers and methods vary by build and configuration.

Optional browser notifications use your browser/operating-system push service. Native notifications use Expo's push service and downstream operating-system delivery infrastructure. The native payload contains a push token, generic ZAWANA update text, a notification identifier and a user identifier. Browser notifications can contain notification details and links. Alert providers receive the information needed to route and deliver the message.

The applications and their database, image storage and technical logs are operated on hosting infrastructure. [CONFIRM HOSTING, STORAGE, BACKUP, LOGGING, EMAIL/SMS AND OTHER PROCESSORS, AND THEIR ROLES AND COUNTRIES.] The code supports SQLite and PostgreSQL; it does not establish which database host or region is used for production.

Public content may load images from external hosts, which receive network requests when the images load. Forms, partner sites and social links open services with their own terms and privacy practices. Information you submit there is handled by that service.

[CONFIRM ANY OTHER ACTUAL DISCLOSURES, INCLUDING LEGAL REQUESTS OR BUSINESS TRANSFERS, AND THEIR LAWFUL CONDITIONS.] No data-sale, advertising-targeting or third-party behavioral analytics integration was identified in the reviewed application code. This does not establish what the operator does outside the applications; [CONFIRM ACTUAL SALE/SHARING/ADVERTISING PRACTICES BEFORE FINALIZING THIS POLICY].

## 5. Device permissions and local storage

The mobile app uses camera access to scan a front-desk QR code and photo selection to let you choose a profile image. The check-in workflow decodes a QR token; no camera-video upload was identified. The selected profile image is uploaded. You can manage camera/photo/notification permissions in device settings; declining a permission can prevent the associated feature. The reviewed app configuration blocks microphone recording, and no location or contacts collection flow was identified.

The website uses browser storage for account access tokens and identity-provider sign-in persistence, language, notification/sound choices and operational state such as payment retry identifiers. A service worker uses IndexedDB to coordinate the active push account. Where the browser refresh-cookie flow is used, it sets an HttpOnly, SameSite=Lax cookie with the Secure flag in production. Access tokens in localStorage are a separate storage mechanism.

The web app can cache approved static assets for installation/loading. Its service-worker policy keeps API, authenticated and uploaded-file requests out of that static cache and does not replay booking or payment writes in the background. Static caching does not make your account or booking data available offline.

On native devices, the application uses Expo SecureStore-backed storage for persistent sign-in and pending booking state. Language and notification preferences are also saved locally. The mobile web fallback uses sessionStorage for booking state. Clearing local storage or uninstalling an app does not erase server records.

No advertising-cookie, session-replay or third-party behavioral analytics integration was identified in the reviewed source. Necessary authentication, diagnostics, push delivery and external images still involve technical processing. [VERIFY DEPLOYMENT-INJECTED SCRIPTS, PROVIDER PRACTICES AND ANY REQUIRED CONSENT BEFORE RELEASE.]

## 6. Security and image visibility

The implementation uses authentication and role checks, session expiration/revocation, credential hashing, input validation, authentication rate limiting and native secure storage. The backend marks API and uploaded-file responses as non-cacheable; production browser refresh cookies use the settings described above. These are specific implemented measures, not a guarantee that every route, host, device or provider is secure.

Profile, coach, course and other uploaded image files are served at static URLs without a sign-in check at the file endpoint. Someone with a file URL may be able to view it. Treat uploaded pictures as unsuitable for confidential documents or sensitive records. Image validation is not a verified malware scan or automatic metadata removal process.

No security measure eliminates all risk. [CONFIRM ACTUAL HTTPS TERMINATION, DATABASE/BACKUP ENCRYPTION, ACCESS REVIEWS, INCIDENT PROCEDURES AND OTHER OPERATIONAL SAFEGUARDS BEFORE MAKING ADDITIONAL CLAIMS.]

## 7. Retention and account closure

[CONFIRM RETENTION PERIODS OR CRITERIA FOR EACH CATEGORY: ACCOUNT/PROFILE, DEPENDENTS, BOOKINGS/ATTENDANCE, CLINIC NOTES, ORDERS/PAYMENTS/REFUNDS, AUTH/SECURITY LOGS, PUSH RECORDS, UPLOADED/REPLACED IMAGES AND BACKUPS.]

The current code gives sessions and verification challenges expiry times and generally limits notification inbox visibility to seven days or an earlier related-event expiry. Expiration or hiding a notification is not the same as deleting its database record. We cannot infer a complete deletion schedule from those time limits.

An administrator can deactivate or mark an account deleted. That blocks account access but does not, by itself, permanently erase the account, historical bookings, appointment notes, financial records, uploaded images or backups. A separate administrator action can release a deleted account's email address; that also does not erase all related records.

Supported mobile accounts can request profile and sign-in identity removal after a recent sign-in and explicit confirmation. This clears profile details and linked coach/doctor contact profiles, revokes application sessions, and removes registered device-alert credentials. Administrator accounts must be managed by another administrator. Apple-linked accounts may require reauthorization on a supported Apple device.

Booking, attendance, appointment, enrollment and financial histories remain, including names or contact details stored in those historical records. An account identifier remains to connect that history. Removing an account does not automatically cancel reservations or request a refund. Profile-photo references are cleared, but underlying uploaded image files are not automatically purged.

If linked sign-in identity cleanup cannot finish immediately, application access remains closed while identifiers needed to finish removal are temporarily retained. The application reports pending cleanup, which an authorized administrator can retry. Do not interpret that pending state as completed removal of every external identity. To request separate image review or other information handling assistance, use [PRIVACY CONTACT EMAIL]. [CONFIRM THE MONITORED REQUEST PROCESS, CLEANUP RESPONSE PERIODS, RETENTION EXCEPTIONS AND BACKUP HANDLING BEFORE LAUNCH.]

## 8. Your controls and requests

Available account controls include editing profile details and photo, signing out, and managing supported security settings. The API also supports revoking all account sessions after recent authentication. Device alerts and sound can be enabled/disabled where supported and configured; you can change device permissions and language preferences.

There is no demonstrated self-service personal-data export or general privacy-request portal. Contact [PRIVACY CONTACT EMAIL] for access, correction, closure or other requests. Any rights you have depend on applicable law and exist independently of whether the application supplies a button. [CONFIRM APPLICABLE RIGHTS, REQUEST METHODS, VERIFICATION, TIMELINES AND ANY REGULATORY CONTACTS.] This draft does not promise a universal right to erase financial/clinical records or a particular export format.

## 9. Children, location of processing and policy changes

The service supports junior coaching and dependent participant records; the reviewed account flow does not verify age or collect verified guardian authorization. [CONFIRM TARGET AGE, MINIMUM ACCOUNT AGE, GUARDIAN PROCESS AND HANDLING OF CHILDREN'S RECORDS.] Do not treat a dependent purchase as proof of compliance with children's privacy requirements.

The arena uses Yangon business times, but that does not establish data residency. [CONFIRM PROCESSING COUNTRIES, INTERNATIONAL TRANSFERS, APPLICABLE LAW AND ANY REQUIRED TRANSFER SAFEGUARDS.] No claim that all information remains in Myanmar is made.

This page will display the effective date of any revised policy. [CONFIRM NOTICE OF MATERIAL CHANGES AND ANY CONSENT REQUIREMENTS.] Questions can be sent to [PRIVACY CONTACT EMAIL] or [LEGAL POSTAL ADDRESS], attention [PRIVACY CONTACT/ROLE].

## Reviewer notes — remove only after resolution

This review draft reflects the repositories described in the evidence inventory; deployed settings, vendor contracts, legal applicability, offline practice and retention have not been independently verified. All bracketed facts remain open. Particular release blockers are live/native identity-removal verification, static image visibility and file-erasure limits, sensitive clinic/dependent records, unknown retention and processor countries, and the mismatch between testing notices and implemented backend writes. Negative code-search findings do not prove that the business never sells/shares data or uses external analytics. Confirm app-store privacy/data-safety declarations against the eventual mobile release. A qualified attorney should review this draft and the operational facts before publication.

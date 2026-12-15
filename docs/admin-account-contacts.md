# Admin account contacts

Admin → Users now supports changing a user's sign-in email. Addresses are trimmed and stored in lowercase. Conflicts are checked against existing accounts (case insensitive) and reserved email identities. A recent Admin session is required for an email change, using the existing account-security policy.

The update keeps the existing user ID, password, bookings, packages and payments. Linked coach contact information follows the same update. In Firebase mode, the canonical identity's email is updated, email verification is reset, Firebase tokens are revoked and application sessions are revoked. An unbound Firebase account cannot be claimed through email lookup. Database mode updates the same account and email alias without creating another user.

If a later database write fails, Firebase email changes are compensated using the original identity snapshot. Token revocation cannot be undone: the affected user may need to sign in again even if the email update rolls back. Failed compensation is logged for operational follow-up.

Phone is required in Admin create/edit forms and for account creation through the API. The local format is `09` followed by 7–9 digits (9–11 digits total), without spaces or punctuation. An explicitly supplied empty, null or malformed phone is rejected by the API. Existing activation/deactivation and password-only actions do not require legacy contact data to be rewritten. This validates the contact format; it does not claim carrier or OTP ownership verification. Unrelated rental and profile contact policies are unchanged.

Verification covers form/API validation, duplicate email rejection, new-email database sign-in, old-email sign-in rejection, preserved password hashes, coach profile synchronization, forbidden non-Admin updates, Firebase synchronization/rollback, alias ownership and session revocation. The browser journey also checks account lifecycle, retained booking/payment records and layouts from 320px to desktop.

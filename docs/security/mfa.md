# Two-step sign-in (doctors and admins)

Doctors and admins can see many patients' records, so they sign in with a password **and** a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and so on). Patients sign in as before.

## How it works

1. A correct password gives a doctor or admin only a short "code step" cookie (`cq_mfa`, 10 minutes, sent only to `/api/auth/mfa`). It is not a session.
2. The first time, `/two-step` shows a QR code. The first code from the app turns two-step sign-in on and shows 10 backup codes once.
3. After that, each sign-in asks for a code. The session token then carries `mfa: true`. A doctor or admin token without it is refused everywhere (`verifyToken`), so old sessions from before this change end too.
4. Doctor and admin sessions last 8 hours at most (patients keep `JWT_EXPIRES_IN`).

Code: `lib/security/totp.ts` (the codes, RFC 6238), `lib/services/mfa.service.ts`, `app/api/auth/mfa/*`, `app/api/users/mfa/*`.

## Safety rules in the code

- The app secret is stored encrypted with `FIELD_ENCRYPTION_KEY`. Backup codes are stored only as SHA-256 hashes.
- A code works once. A backup code is removed when used.
- 5 wrong codes lock the code step for 15 minutes (stored in the database, so it holds on every server).
- Once two-step sign-in is on, a password alone can never add a new phone. Moving to a new phone (Settings) needs a current code, and it signs out every other device.
- A password reset in the middle of a sign-in cancels it.

## Lost phone and no backup codes

Check who is asking first, for example by calling them back on a number you already have. Then:

```
npm run mfa:reset -- someone@clinic.com          # shows the account
npm run mfa:reset -- someone@clinic.com --yes    # resets it
```

This turns two-step sign-in off and signs them out everywhere. Their next sign-in sets up a new app. Until then, the password alone is enough to set up a phone, so they should sign in soon.

## Known limits

- Someone who knows a staff password can lock that account's code step for 15 minutes by typing wrong codes. They still cannot sign in. Changing the password stops it.
- The first setup trusts whoever has the password at that moment (this is normal for authenticator apps). New doctors should sign in soon after they sign up.

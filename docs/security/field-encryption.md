# Field encryption for visit notes

Four fields of each visit record are stored encrypted: `chiefComplaint`, `diagnosis`, `clinicalNotes` and `treatmentPlan`. Anyone who gets a copy of the database (a leaked backup, a stolen password) sees only `enc:v1:...` there. The app decrypts them when it reads a record. The code is in `lib/security/fieldEncryption.ts`.

## The key

`FIELD_ENCRYPTION_KEY` is 32 random bytes in base64. Make one with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- Put the **same** key in Vercel (Settings > Environment Variables) and in `.env.local` if your computer uses the same database. A record written with one key cannot be read with another.
- Keep a copy outside Vercel, for example in a password manager. **If the key is lost, the encrypted notes are lost.** Backups of the database do not help without it.
- Never commit it. CI and the integration tests use their own test-only key on throwaway databases.
- Without the key the app still starts, but saving or opening a visit note fails with an error that names this file.

## Turning it on for existing data

1. Add the key to Vercel and `.env.local`.
2. Deploy.
3. From your computer, with `.env.local` pointing at the production database: `npm run db:encrypt -- --check` (counts records still in plain text), then `npm run db:encrypt`. It is safe to run again.

Until step 3, old records are read as they are, and new ones are encrypted.

## Limits

- Encrypted fields cannot be searched, sorted or grouped in the database. Nothing in the app does that today. Do not add a query on these fields.
- A new key later: the stored values start with `v1`, so a `v2` key can be added next to the old one and records re-encrypted with a script like `db:encrypt`.

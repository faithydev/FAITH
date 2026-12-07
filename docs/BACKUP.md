# Backups and restore

The live database has no backups of its own (Render's free Postgres keeps none, and it expires
about 30 days after it was created). FAITH makes its own, in two independent ways.

## 1. The API's nightly backup (on by default)

The API backs the database up itself, with nothing outside the app: no GitHub Actions, no
`pg_dump`. Every half hour it checks the newest backup; when that is older than 20 hours it makes
a new one, so there is one a day. Each backup is:

- one consistent snapshot of every table (a single `REPEATABLE READ` transaction),
- streamed through gzip and AES-256-GCM into a temporary file, never held in memory,
- stored in object storage under `backups/app/` (Cloudflare R2 bucket `faith-files` on the live
  site), named `faith-YYYYMMDDTHHMMSSZ.faithbk`,
- kept for `BACKUP_KEEP_DAYS` days (14 by default); the three newest always stay.

Founders (super admins) see the list in **Admin > Settings > Backups**, can make one at once with
**Back up now**, and can download any of them. Every backup made by hand and every download is
written to the audit log.

| Setting (Render > Environment) | Meaning |
| --- | --- |
| `BACKUP_ENABLED` | `true` by default in production; `false` turns the nightly run off |
| `BACKUP_PASSPHRASE` | Optional. The key backups are encrypted with. Without it the key is `APP_ENCRYPTION_KEY` |
| `BACKUP_KEEP_DAYS` | Days to keep backups, 3 to 365, default 14 |

**Keep the key outside Render.** Copy `APP_ENCRYPTION_KEY` (or your `BACKUP_PASSPHRASE`) from
Render's Environment tab into your password manager now. Without it no backup can be opened, and
a restored database also needs `APP_ENCRYPTION_KEY` to read the secrets stored in it (two-factor
keys, webhook secrets). If you set a `BACKUP_PASSPHRASE` later, older backups still need the old
key.

## 2. GitHub Actions (`Database backup` workflow, optional)

A second, independent copy made with `pg_dump` by GitHub. It only runs while GitHub Actions work
for the account (they are currently blocked by a billing issue on the GitHub account). It needs
these repository secrets (**Settings > Secrets and variables > Actions**):

| Secret | Where it comes from |
| --- | --- |
| `BACKUP_DATABASE_URL` | Render > `faith-db` > **Connect** > **External Database URL** |
| `BACKUP_PASSPHRASE` | A long random passphrase you keep in your password manager |
| `R2_ENDPOINT` | The same value as `S3_ENDPOINT` on Render |
| `R2_ACCESS_KEY_ID` | The same value as `S3_ACCESS_KEY_ID` on Render |
| `R2_SECRET_ACCESS_KEY` | The same value as `S3_SECRET_ACCESS_KEY` on Render |

Those files go to `backups/faith-*.dump.enc`. To open one: `openssl enc -d -aes-256-cbc -pbkdf2
-iter 600000 -in <file> -out faith.dump`, then `pg_restore --no-owner --no-privileges --dbname
"$NEW_DATABASE_URL" faith.dump`.

## Restoring an app backup

The restore loads a backup into an **empty** database whose schema is already migrated. It runs
in one transaction: it either completes or changes nothing. The ledger's own checks (balanced
transactions, matching currencies) run on the restored rows, and every foreign key is checked at
the end.

1. Download the backup: Admin > Settings > Backups > **Download** (or from the R2 bucket).
2. Check that the file opens with your key (touches no database):

   ```bash
   APP_ENCRYPTION_KEY='<the key>' node scripts/restore-backup.mjs faith-20261201T030000Z.faithbk --check
   ```

3. Create the new database (for example on Neon) and apply the migrations to it:

   ```bash
   DATABASE_URL='<new database url>' pnpm db:migrate
   ```

4. Load the backup:

   ```bash
   APP_ENCRYPTION_KEY='<the key>' TARGET_DATABASE_URL='<new database url>' node scripts/restore-backup.mjs faith-20261201T030000Z.faithbk
   ```

   Use `BACKUP_PASSPHRASE='<passphrase>'` instead of `APP_ENCRYPTION_KEY` if backups were made
   with one. The script refuses a database that already holds any rows.

5. Point the API at the new database (below) and keep the same `APP_ENCRYPTION_KEY` on Render.

## Moving off Render's free Postgres (before about 9 December 2026)

**Where to:** Supabase's free plan, region Frankfurt (`eu-central-1`, next to the API on Render).
It stays on around the clock with no monthly compute limit, and gives 500 MB. Neon's free plan
gives 100 compute hours a month, and the API's worker touches the database every few seconds, so
a Neon database would never sleep and would run out of hours in the middle of each month.

1. Supabase: **New project**, region **Central EU (Frankfurt)**, a long database password.
   Then **Connect** > **Session pooler** and copy the URI (put the password into it). Do not use
   the "Direct connection": it is IPv6 only, and Render cannot reach it.
2. Render: `faith-db` > **Connect** > **External Database URL**.
3. Put both into `.env.migrate` at the root of this repository (ignored by Git):

   ```
   SOURCE_DATABASE_URL=<Render's External Database URL>
   TARGET_DATABASE_URL=<Supabase's Session pooler URI>
   ```

4. Copy everything, in one consistent snapshot, with every row counted on both sides:

   ```bash
   pnpm --filter @faith/database build
   node scripts/move-database.mjs --env .env.migrate
   ```

   It applies the migrations to the new database first and refuses one that already holds rows.
   Anything written to the old database after the copy is not in the new one, so do it when few
   people use the site, and switch right after.
5. In `render.yaml`, replace the `DATABASE_URL` entry's `fromDatabase` block with `sync: false`,
   push, and paste the Supabase URI on Render (Environment tab, `DATABASE_URL`). The API restarts
   on the new database; its nightly backups continue there. Delete `.env.migrate`.

TLS: the API checks Supabase's server certificate against Supabase's published root CA (bundled
in `packages/database/src/tls.ts`), so nothing about certificates needs to be set.
`DATABASE_SSL` (`verify`, `no-verify`, `off`) overrides that for other providers.

The other way still works: Admin > Settings > Backups > **Back up now** and **Download**, then
restore the file into the new database (steps 2 to 4 of "Restoring an app backup" above).

## Practise a restore

A backup is only as good as the last restore that worked. Once a month, restore the newest
backup into a scratch database (a Neon branch works) and check that people, orders and products
are there. The automated tests do the same on every run (`database backups` in
`apps/api/test/platform.test.ts`).

# Supabase-backed staging runbook

This runbook is for the invite-controlled BStudioB staging pilot. It does not
create a Supabase project, change Render, add DNS, or request credentials.

## Owner-controlled prerequisites

1. Create a Supabase Free project in the BStudioB account.
2. Record the project region and project reference in the private host sheet;
   do not put either the database password or connection URL in Git.
3. Obtain the shared pooler connection URL from Supabase and add it to the
   Render service as the secret variable `DATABASE_URL`.
4. Set `DATABASE_BACKEND=postgres` and keep `ALLOW_SAMPLE_DATA=false`,
   `ENABLE_LIVE_SCRAPING=false` and `PROVIDER_SYNC_ENABLED=false`.

Use the pooler connection for the Flask service. The browser must never receive
the database URL, a Supabase service key or a provider credential.

## Apply the schema

Run this from a controlled terminal with `DATABASE_URL` already supplied by the
host environment. The value is not printed by the command:

```sh
python scripts/migrate_database.py
```

The command accepts PostgreSQL URLs only and applies the version in
`migrations/versions/`. The web process refuses to start serving the database
if `device_catalogue_metadata` is absent.

If an existing reviewed SQLite pilot must be moved into this database, use the
one-time migration command after applying the schema:

```sh
python scripts/migrate_catalogue_to_postgres.py --source-database /path/to/devices.db
```

It reads the source database locally, rejects sample/fixture records, validates
through the same feed contract as the operator API, and carries offers,
affiliate attribution, benchmark evidence, security evidence, support
lifecycle and image-licensing fields across. It does not fetch retailer pages.

## Load reviewed catalogue data

Use the protected operator import or the local CLI after validating the feed:

```sh
python scripts/import_catalogue.py --feed catalogue-feed.example.json
```

The pilot catalogue must contain only approved sources. Provider adapters may
produce drafts, but no live retailer scraping is enabled by this runbook.

Before public browsing is enabled, verify for every rated device:

- exact model and OS identity;
- a licensed image and attribution;
- two current total-price vendor offers;
- model-linked security evidence and matching support lifecycle;
- measured or independently published benchmark evidence;
- plain-English hardening and performance guidance.

Incomplete products can remain visible with an evidence warning, but their
security/performance ratings must remain `Unrated`.

## Verification checklist

```sh
python -m pytest -q
npm run build --prefix frontend
```

Then verify the hosted service manually:

- `/healthz` returns service health;
- `/readyz` confirms the PostgreSQL schema and current catalogue state;
- `/` loads the React app;
- catalogue pages show freshness/evidence labels;
- detail pages show images, security, performance, OS/support and hardening;
- offers are sorted by total price;
- unauthorised operator routes return `401` or `503`;
- stale or failed imports leave the last known-good catalogue intact.

## Free-plan boundary

Supabase Free and Render Free can pause or sleep. Free Supabase does not provide
managed backups or point-in-time recovery, so export and restore must be
rehearsed before any important data is entered. A paid upgrade, backups,
monitoring, operator identity and approved provider/affiliate terms remain
required for production use.

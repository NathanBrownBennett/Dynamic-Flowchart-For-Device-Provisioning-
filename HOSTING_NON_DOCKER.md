# Non-Docker hosting path

Docker is optional. The application can run as a normal Python WSGI service:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python app.py
```

For a hosted process, use the included `Procfile` or the equivalent command:

```sh
gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 4 wsgi:app
```

The host must provide Python 3.10+ and either the Graphviz system binary or no
Graphviz at all—the app generates a readable SVG fallback when Graphviz is
unavailable. Local development defaults to SQLite through `DATABASE_PATH`.
Hosted staging can use Supabase PostgreSQL by setting `DATABASE_BACKEND=postgres`
and a secret-only pooled `DATABASE_URL`. Keep one worker while the free pilot is
in use.

Run the hosted schema migration explicitly before starting the service:

```sh
DATABASE_URL="$DATABASE_URL" python scripts/migrate_database.py
```

The migration command accepts only a PostgreSQL URL, does not print it, and the
application refuses to serve an unmigrated PostgreSQL database. Supabase Free
is a pilot dependency: projects may pause and the Free plan does not provide
managed backups or point-in-time recovery. Export and restore rehearsal are
required before treating the service as production infrastructure.

## Subdomain shape

The intended public service is a founder-approved subdomain such as
`provisioning.bstudiob.co.uk`. Set `SERVE_FRONTEND_AT_ROOT=true` so the React
application is served at `/`, while Flask continues to serve `/api/v1/*` and
the protected operator routes. DNS, TLS, hosting-account setup and reverse
proxy configuration remain external approval steps.

The public showcase remains separate from this interactive service. It should
not share operator endpoints, credentials or database access.

## Product data boundary

The first hosted version should use a reviewed catalogue plus permitted product
feeds or affiliate APIs. Browser requests must not scrape retailers directly.
Provider ingestion belongs in a bounded background job with source attribution,
retrieval timestamps, expiry, retries, and safe stale-cache behavior. Retailer
terms and commercial/affiliate arrangements must be approved before enabling
any live provider integration.

The first approved feed can be loaded through the protected
`POST /admin/catalogue/import` endpoint. It accepts a JSON object containing a
`source`, optional HTTPS `source_url`, optional `retrieved_at`, and 1–500
product records. The endpoint validates the records and replaces the pilot
catalogue atomically; it does not fetch the supplied URL. Keep the bearer token
private and use a real operator authentication layer before exposing this path
to a public network.

For a local or scheduled operator import, use the equivalent CLI without
network access:

```sh
python scripts/import_catalogue.py --feed catalogue-feed.example.json
```

For the one-time move from an existing reviewed SQLite pilot into the hosted
PostgreSQL database, run the read-only source conversion and validated import
from a controlled machine with both `DATABASE_URL` and the target schema ready:

```sh
python scripts/migrate_catalogue_to_postgres.py --source-database /path/to/devices.db
```

This command rejects sample/fixture records, preserves evidence and offer
metadata, and does not contact retailers. Use `--validate-only` to validate the
converted feed without replacing the target catalogue; it still requires the
PostgreSQL URL so Flask does not bootstrap or modify a local SQLite database.

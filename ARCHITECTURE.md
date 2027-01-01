# Device Provisioning Toolkit architecture

## Current implementation

The application is a Flask 3 web app served by `wsgi.py` through Gunicorn in
the hosting image. `app.py` owns the HTTP routes, scoring/rule engine, SQLite
queries, Graphviz flowchart generation, response headers and operator gates.
`device_scraper.py` contains CSV loading plus optional Amazon/Currys HTTP
adapters. `create_db.py` is the original local database builder; the app now
also creates the minimum pilot schema at startup when the configured database
file is absent.

The normal read flow is:

```text
browser -> Flask route -> SQLite catalogue -> rule/scoring engine -> Jinja template
                                      \-> Graphviz SVG for device detail pages
```

The React/Vite migration uses this boundary (served at `/` in the current
Render configuration, with `/app/` retained as a compatibility path):

```text
browser -> /app/ React bundle -> /api/v1/* Flask contract -> existing rule engine/SQLite
                              \-> Flask-only operator routes, proxy, refresh jobs and health
```

## Versioned API contract

The frontend only relies on these read-oriented endpoints. All catalogue,
recommendation, comparison and source-status endpoints require a server-verified
product entitlement; the public health endpoint contains no catalogue state.

- `GET /api/v1/healthz` → minimal liveness/service/API version only.
- `GET /readyz` → database/data readiness for a hosting probe.
- `GET /api/v1/catalogue/status` → product/offer/evidence coverage plus
  source/freshness summaries and provider descriptors.
- `GET /api/v1/criteria` → bounded, data-backed categories, brands, operating
  systems, use cases and business-role choices.
- `GET /api/v1/sources/{source}/status` → coarse source freshness status only.
- `GET /api/v1/devices` → `{items, page, page_size, total, live_scraping}`.
- `POST /api/v1/search` → the same collection envelope; filters are bounded and
  validated server-side.
- `GET /api/v1/devices/{id}?use_case=...&work_profile=...` → context-aware
  `{item, api_version}` or a JSON 404.
- `GET /api/v1/devices/{id}/comparisons?use_case=...&work_profile=...` →
  context-aware `{items, total, api_version}`.
- `POST /admin/catalogue/import` → protected operator-only feed ingestion;
  validates and atomically replaces the pilot catalogue.

Device items retain the existing rule-engine shape, including security score,
transparent score factors, performance benchmark indices, OS and hardware
ratings, plain-English experience comments, hardening/performance actions and
vendor links/offers. Explicit vendor offers are sorted by verified total-known
price and carry provider, check/expiry timestamps. The public contract does not expose
operator tokens or mutation endpoints.
Each item also exposes catalogue source, retrieval, expiry, support, warranty,
image-licence, evidence-quality and availability fields. Security responses
expose the selected recommendation context, score version, evidence quality,
score factors and limitations.

Live retailer requests are disabled. The local fixture contains product-shaped
records for deterministic development but is hidden by the production default;
it is not a live price feed. Missing vendor offers are shown as “price not
currently verified”, never invented or ranked. A permitted provider/API feed
must populate `device_offers` before the service can claim current vendor
pricing. Provider contracts and run bookkeeping live under `integrations/`;
adapters return not-configured until approval and host-side credential
injection.

## Route boundary

| Route group | Purpose | Hosting status |
| --- | --- | --- |
| `GET /`, `/app/*`, `/assets/*` | Static React application shell and assets; no embedded catalogue | Public shell only; API calls remain denied until entitlement is verified |
| `GET /api/v1/catalogue/status`, `/sources/*`, `/devices*`, `/criteria`; `POST /api/v1/search` | Catalogue, device, comparison, and source data | Server-verified product entitlement required; no production verifier is configured, so requests fail closed |
| `GET /device/<id>`, `/flowchart/*`, `/static/flowcharts/*`, `/static/images/<number>.jpg` | Legacy device pages and catalogue imagery | Server-verified product entitlement required |
| `GET /resources`, `/flowchart`, `/healthz`, `/readyz`, `/api/v1/healthz` | General help links, retired route notice, liveness and readiness | Public; health responses expose no catalogue counts or state |
| `POST /compare-devices` | Retired legacy endpoint | Returns `410 Gone` |
| `POST /generate-hardening-script` | User operation that produces device guidance | Server-verified product entitlement required; also rate-limited |
| `POST /search-live`, `/get-current-price` | Cached catalogue/provider access | Server-verified product entitlement required; live retailer scraping stays disabled |
| `POST /refresh-devices`, `/async-refresh`, `/validate-links` | Catalogue refresh/validation | Bearer operator gate; keep private until session auth, CSRF, audit logging and role checks exist |
| `GET /api/image-proxy` | Image compatibility proxy | Server-verified product entitlement plus HTTPS exact-host allowlist, public-DNS check, no redirects, content-type and 5 MiB limit |

The local entitlement adapter now exchanges a Firebase ID token with the
Product License Manager's `/api/auth/firebase/session` endpoint, then checks
`/api/entitlements/device-provisioning-toolkit` using the returned server-held
session cookie. It accepts only the exact product and `allow: true`; missing or
invalid identity is denied, and an unavailable or mismatched service fails
closed. The local PLM source currently issues the `plm_session` cookie used by
the adapter. This code-level contract has not yet been verified against the
deployed PLM staging service, and the DPT candidate has not been deployed. Do
not treat an email, browser-only session, client-side flag, or unverified
bearer token as proof. Once deployed, missing credentials should receive
`401`, denied entitlements `403`, and a licensing outage `503` without reading
catalogue data.

## Configuration and data

All operational values come from environment variable names documented in
`.env.example`; no credential values belong in source control. SQLite is
single-instance pilot storage and the in-process caches are per-worker. A
production boundary needs a managed database, shared cache, background worker,
provider egress policy, structured logs, metrics, alerting, backups and a
recovery test.

The interactive frontend shell may be publicly reachable, but device and
catalogue data are licensed and remain unavailable until the server verifies an
entitlement. The static showcase is separate. The guided workflow does not
collect public account data or organisation inventory in v1.

## Public showcase boundary

`showcase/index.html` is static and contains no Flask or provider behavior. It
can be deployed as the public BStudioB showcase at
`https://provisioning.bstudiob.co.uk/` once the founder approves hosting and
DNS. The interactive Flask service should be routed separately and controlled;
this repository does not create that DNS record or hosting service.

## Licence

The repository uses the included **Custom Personal License**. It grants the
repository owner exclusive use/copy/modify/distribute permission, is
non-transferable and may not be sublicensed or redistributed without written
consent. This is an IP/licensing blocker for any third-party or public
redistribution until the owner confirms the intended BStudioB arrangement.

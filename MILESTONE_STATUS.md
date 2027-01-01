# Milestone status and founder handoff

## Direct entitlement candidate (2027-01-01)

The current isolated branch combines the protected-data gate, Supabase storage
work and MacDexSec onboarding from the existing branches. It replaces the
two-request PLM session exchange with one fixed DPT entitlement request. The
PLM Worker candidate verifies the Firebase ID token and reads the current
licence on every request. A denied, revoked or unavailable decision fails
closed. It does not depend on PLM cookies or the authentication route's
30-request budget. The Worker uses D1-backed sessions for its other routes;
the process-local session warning below described the separate Node server.

Local checks: Python backend 70 passed with 11 subtests, frontend 14 passed,
PLM Worker 81 passed and one optional test skipped, and Chromium browser 11
passed with deterministic identity fixtures. Hosted checks remain pending. The
public DPT host still serves anonymous protected data.

**Release decision: containment only.** The current public host exposes
catalogue data and images anonymously. Deploying this gate before the PLM
route is available will deliberately close those reads while leaving licensed
browse unavailable (`503`). That is not a usable product release. After the
hosted anonymous-deny matrix passes, stage the PLM Worker, then verify an
authorised licensed-user journey, revocation, outage and operator-mutation
boundaries. Do not claim the product is fully launched until those checks pass.
Earlier entries are historical snapshots, including the old cookie-based adapter.

Date: 2026-10-24

## Entitlement integration verification follow-up (2026-10-24)

The isolated candidate remains local on `codex/dpt-auth-gate-sd`; no push,
merge, Render action, DNS change, credential change or publication was made.
The candidate diff was reviewed without removing unrelated/generated work.
`.DS_Store`, Python bytecode and Playwright's generated `test-results` state
are excluded from the release candidate and remain untouched in the worktree.

- Compared the DPT adapter with the local Product License Manager implementation:
  the PLM session manager issues an HttpOnly `plm_session` cookie. Corrected
  the DPT server-to-server adapter to accept and forward only that cookie to
  the fixed, HTTPS-allowlisted PLM host. Added a regression test for the real
  cookie name. The session cookie remains server-side and is never returned to
  the browser.
- Updated the architecture description to distinguish the implemented local
  Firebase-session/entitlement contract from the still-unverified deployed PLM
  contract. Removed a stale test-server setting that implied licensing could
  be disabled through an environment variable.
- Closed an additional client-side fail-closed gap: if Firebase's auth-state
  observer errors after a prior grant, the app now clears the bearer-token
  provider and every cached product view. Added a focused regression test.
- Local verification: Python backend 73/73, frontend unit/contract tests 14/14,
  Chromium end-to-end 10/10, and the Vite production build passed. Python
  compilation and `git diff --check` passed. E2E uses deterministic Firebase
  and entitlement fixtures, not a real user or live entitlement.
- BStudioB parent reported a fresh anonymous hosted check: `/healthz` returned
  200 and `/api/v1/criteria` plus `/api/v1/devices` returned 200, with 24
  catalogue records from the latter. No response body was re-fetched or
  retained here. This establishes the currently deployed host is still not
  protected by the local candidate.

**Release decision: NO-GO.** The candidate is not deployed. Do not describe the
hosted app as login- or licence-protected. Before staging, the founder must
provide the approved PLM staging deployment/contract and an authorised test
account or arrange the test sign-in without sharing credentials in source
control or chat. Then rerun hosted checks for anonymous denial, licensed
browse, sign-out, expiry/revocation, licensing outage, and operator mutations.
The current PLM source's in-process session map and the Render service's
ephemeral/free-tier storage are not evidence of durable session or catalogue
state. No production/release approval is inferred from local test success.

## Static-asset authorization follow-up (2026-10-23)

Work completed only in `/Volumes/Adobe Scratch Disk/BStudioB LTD/device-provisioning-toolkit`
on `codex/dpt-auth-gate-sd`. The Developer checkout, GitHub, Render, DNS and
other provider state were not changed. This follow-up is local and has not been
deployed.

- Classified every file currently under Flask `static/` as either explicitly
  public UI or entitlement-protected; a test requires the classification to
  match the complete on-disk inventory. Screenshots, product images and
  flowchart assets require a valid product entitlement. Unknown files fail
  closed, paths are canonicalised, and symlink escapes are rejected.
- Added protection to the legacy flowchart URL as well as Flask's static route.
  Anonymous access to the legacy route remains denied, and it cannot follow a
  symlink outside the static tree. Protected static retrieval shares the
  existing bounded per-IP request budget, preventing repeated image requests
  from multiplying central entitlement-service calls. The same budget runs
  before entitlement checks on the legacy flowchart route and the server-rendered
  homepage fallback when the React build is unavailable.
- Completed the local Firebase browser-config and central entitlement-service
  integration, plus a React/Firebase test-only adapter for browser tests. The
  only public authentication bootstrap returns validated browser-safe config;
  catalogue data still requires a server-side entitlement result. The default
  licensing host is the approved staging endpoint. No production host or live
  Firebase identity/entitlement path has been verified.
- Browser verification exposed a missing `/dpt-mark.svg` response. Added a
  narrow route to serve only that public built brand asset and a regression
  test; the subsequent Chromium run confirmed HTTP 200 and SVG content type.

Verification after this follow-up: Python backend 66/66, frontend 11/11
(including nested cases), Chromium 7/7, Vite production build passed, and
`git diff --check` passed. The Python suite emits a pre-existing
`pytest-asyncio` loop-scope deprecation warning. Browser authentication and API
responses use deterministic test fixtures; these checks do not prove live
Firebase/PLM interoperability or a deployed access boundary.

### Latest hosted check — NO-GO (2026-10-23 18:04 UTC)

BStudioB operations supplied a fresh unauthenticated response-code check for
`https://provisioning.bstudiob.co.uk/`: `/` returned `200`,
`/api/v1/auth/config` returned `404`, `/static/flowchart.png` returned `200`,
and `/static/images/1.jpg` returned `200`. These are response codes only; no
response bodies or product data were downloaded or logged, and no state was
changed. This is direct current evidence that the local access-control patch
is not deployed and the hosted static assets remain publicly fetchable.

**Release decision: NO-GO.** Keep the hosted service out of invite-only and
production use until an explicitly approved deployment is completed and
hosted tests demonstrate the intended anonymous denials and licensed-user
access for catalogue APIs and protected static assets. Also verify denied and
unavailable licensing states, mutation routes and security headers. The `200`
root response alone is not proof of the login gate; the `404` auth bootstrap
and protected-asset `200` responses show the current host does not match the
local implementation.

The original security remediation section below is historical where it says
the central entitlement integration is absent. The integration is now present
locally, but its live contract and the hosted route matrix remain unverified.
Before any staging release, complete a reviewed patch, verify the exact central
service contract and approved host, obtain explicit rollout approval, deploy,
then test anonymous denial, licensed allow, denied account, service outage,
protected static assets and admin mutation routes on the hosted service. No
push, merge, deployment, DNS/hosting change, payment or legal acceptance was
performed here.

## Historical implementation record: product-data entitlement boundary (2026-10-23)

Implemented locally in the isolated worktree
`/Volumes/Adobe Scratch Disk/BStudioB LTD/device-provisioning-toolkit` on
branch `codex/dpt-auth-gate-sd`. The original developer checkout was left
untouched. This work has not been pushed, merged, or deployed.

- Anonymous reads of catalogue, device, criteria, search, comparison, source,
  legacy device-page, generated-flowchart, catalogue-image, image-proxy and
  device-guidance routes now fail before database access.
- Health/readiness endpoints expose only operational status; general help
  links, the retired-flowchart notice, the non-data React shell and generic
  interface backgrounds remain public.
- The route gate requires a bounded Bearer token and a server-side entitlement
  decision. It returns `401` for missing/malformed credentials, `403` for a
  denied entitlement, and `503` if licensing is unavailable. A test-only
  bypass is set directly by isolated test fixtures and cannot be enabled by a
  deployment environment variable.
- At the time of this entry, the central contract was not yet implemented.
  The later local adapter now exchanges a Firebase ID token for a server-held
  PLM session and requires `allow: true` for the fixed DPT product key. Its
  cookie-name compatibility is regression-tested locally; deployment parity
  and a real authorised account journey remain unverified. Never substitute
  an email, client-side session or unverified flag for the central decision.
- A DPT main-thread read-only probe reported anonymous `200` responses from the
  public staging service before this local fix. The deployed service remains
  exposed until a reviewed release is authorised and deployed; this local
  branch does not change the live endpoint.
- Remaining gates are the ones in the 2026-10-24 follow-up above: confirm the
  deployed PLM contract and authorised test account, obtain specific staging
  rollout approval, then verify the hosted access matrix without retaining
  product response bodies.

## Current implementation pass: Supabase-compatible free pilot

Implemented locally on branch `codex/dpt-supabase-pilot`; no push, merge,
Render change, Supabase project, DNS change, credential entry or publication was
performed.

- Added a shared SQLAlchemy-backed storage boundary for local SQLite and hosted
  PostgreSQL/ Supabase pooler connections. SQLite remains the deterministic
  local-test backend; hosted startup refuses to serve an unmigrated PostgreSQL
  schema.
- Added versioned Alembic schema migration for the catalogue, offers, benchmark
  evidence, security evidence, support lifecycle and provider-run tables.
- Added a one-time `scripts/migrate_catalogue_to_postgres.py` command. It reads
  a local SQLite catalogue read-only, rejects sample/fixture records, validates
  through the normal feed contract, and preserves vendor/affiliate/evidence/
  support/image metadata before writing the target catalogue.
- Changed the Render blueprint to native Python/Gunicorn (no Docker required),
  one worker for the Free pilot, `autoDeploy: true`, Postgres secret-only
  configuration, a 50-product target and safe provider/scraping defaults.
- Added a disabled-by-default scheduled reviewed Google Sheet sync workflow;
  missing GitHub secrets cause a no-op and provider data is not fabricated.
- Added target-product and evidence-coverage gates to the read-only quality
  profile. Security/performance ratings remain withheld until model-linked
  evidence, support lifecycle and benchmark coverage are present.

Verification for this pass:

- Python backend suite: 44 passed.
- Frontend contract suite: 3 passed.
- Vite production build: passed.
- Python compilation: passed.
- SQLite-to-feed migration tests: 2 passed, including sample rejection.
- `git diff --check`: passed.

Remaining owner-controlled setup before a live Supabase-backed service:

1. Supabase capacity is currently blocked: the BStudioB Free organisation
   already has two active projects, Buildy and Inspire Production, which uses
   the Free allowance of two active projects. A third project requires pausing
   one existing project or choosing paid capacity. Neither was changed. A
   separate Free organisation does not add another allowance for the same
   owner/admin. The create-project form is prepared for `device-provisioning-
   toolkit-staging` in London, with Data API disabled and automatic RLS enabled;
   it is waiting for owner-controlled database-password entry and project
   creation.
2. Once a Free slot is available, add the new project's pooled PostgreSQL URL
   to the Render service as the secret `DATABASE_URL`.
3. Run `python scripts/migrate_database.py`, then load only an approved,
   licensed catalogue; the target is 50 reviewed devices with at least two
   current vendors per rated device.
4. Configure approved provider/affiliate credentials and terms only after the
   owner accepts them; keep live scraping disabled.
5. Rehearse export/restore, monitoring, rate-limit and hosted browser checks.
6. Keep the service invite-only until authentication/roles, durable storage,
   backups and the evidence gates pass. Free-plan hosting is staging, not a
   production-readiness claim.

Supabase Free project allowance was checked against the active BStudioB
dashboard on 2026-09-23 and the current official pricing/billing documentation:
two active projects per owner/admin allowance. No existing project was paused
and no paid upgrade was selected.

## Completed locally

- The Flask application has a production WSGI entrypoint (`wsgi.py`), a safe
  `/healthz` endpoint, security headers, bounded request sizes and rate
  limiting.
- The application runs without Docker. Gunicorn, a virtual environment and
  the `Procfile` are the intended pilot path; Graphviz is optional because a
  readable SVG fallback is available.
- The React/Vite interactive frontend is served by Flask when
  `SERVE_FRONTEND_AT_ROOT=true`. Flask remains responsible for API routes,
  operator authentication, refresh operations, image proxying, persistence
  and health checks.
- The read-only API is versioned under `/api/v1`. The frontend shows plain
  English recommendations, security and performance considerations,
  benchmark-style comparisons, retailer links and catalogue freshness/source
  information.
- Catalogue imports are local-file/operator controlled, validated, bounded and
  atomic. Live retailer scraping remains disabled by default.
- Image proxying is restricted to HTTPS hosts on an explicit allowlist, with
  DNS checks, no redirects, timeouts, content-type checks and a 5 MiB limit.
- The static public showcase remains separate from the interactive application.
- SQLite limits, the future database/cache/worker/observability boundary and a
  no-PII self-service architecture are documented.
- Local staging/sample-feed acceptance, browser requirements, and names-only
  host/DNS preparation sheets are documented in
  `STAGING_SAMPLE_FEED_ACCEPTANCE.md`, `BROWSER_TESTING.md`,
  `HOST_ENVIRONMENT_SHEET.md` and `DNS_TLS_CHANGE_SHEET.md`.
- An approved Railway staging route is prepared locally in
  `STAGING_RAILWAY_RUNBOOK.md`. The SQLite pilot is constrained to one
  Gunicorn worker; no Railway service, project, volume or domain has been
  created.
- A no-cost Render Free staging blueprint is prepared in `render.yaml`. It is
  intentionally disposable (`/tmp` SQLite), read-only/demo-oriented and has
  no custom domain or secret values.
- Render staging is live as the separate service
  `bstudiob-device-provisioning-staging` at
  `https://bstudiob-device-provisioning-staging.onrender.com`, deployed from
  commit `1904ba5` on the Free plan. This is separate from Buildy; no payment,
  upgrade or custom domain was added.
- Founder reports that the existing Railway workspace was downgraded to its
  Free plan. This preserves a no-cost staging option, but the plan, service
  health, persistence and public URL remain unverified from this worktree.
- Railway currently reports that the Free-plan resource-provisioning limit is
  exceeded, so a separate device-provisioning project cannot be created there
  without an upgrade. The existing Buildy project is intentionally not being
  reused.
- The current implementation pass adds context-aware Personal/Work/Government
  detail and comparison responses, business-role choices, score-version and
  evidence limitations, catalogue support/freshness/licence fields, and a
  guided domestic/small-business React workflow.
- Vite assets are explicitly served at `/assets/*` when the React bundle is
  mounted at the Flask root, covering the hosted same-service deployment path.
- The static showcase now provides a no-PII manual invite instruction without
  adding public account creation.
- The local React pilot has been visually refreshed to restore a stronger
  product identity: branded navigation, clearer hero hierarchy, decision
  snapshot, use-case cards, trust signals, responsive catalogue cards and a
  cleaner review surface. API and security boundaries are unchanged.
- The catalogue decision model now exposes transparent v2 score factors,
  security/OS/hardware/performance ratings, plain-English experience comments,
  and per-device hardening and performance guidance. Results are ordered by
  security score first, then performance, with price as a later tie-breaker.
- The validated catalogue feed now supports bounded `device_offers` records.
  Offers are HTTPS-only, retain check/expiry/source metadata, and are returned
  cheapest first with unknown prices last. The existing 34 CSV-backed records
  have real product names and specifications, but they do not have current
  approved vendor offers attached.
- When no approved offer feed is present, the UI shows vendor search links as
  unverified links and explicitly says that no live price has been supplied;
  it does not present demo prices or pretend that a search link is a quote.

## Render staging evidence (2026-08-20)

- Service status: Live; Docker runtime; one Free-plan service; no custom
  domain.
- `GET /healthz`: HTTP 200, `{"service":"device-provisioning-toolkit","status":"ok"}`.
- `GET /`: HTTP 200 and the React/Vite application shell is served.
- Response checks include HSTS, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY` and a restrictive Permissions Policy.
- Render Free instances sleep when idle and the SQLite database is on `/tmp`;
  this is disposable staging only. Live scraping remains disabled.

## Verification completed

- Backend unit/security suite: 11 tests passed.
- Frontend API contract suite: 3 tests passed.
- Vite production build: passed.
- Python compilation for the application, WSGI entrypoint and catalogue CLI:
  passed.
- Catalogue import CLI smoke test with a temporary SQLite database: passed.
- Disposable staging restart-preservation and malformed-feed atomicity checks:
  passed.
- Invite-only static showcase wording check: passed.
- `git diff --check`: passed.
- Playwright Chromium end-to-end suite: 7 tests passed after the local
  Chromium prerequisite was installed.
- The updated guided-flow browser suite: 7 tests passed, including domestic,
  business-role and Government context retention, plus decision-summary
  download coverage.
- The disposable sample-feed API smoke path passed for health, React root,
  criteria, catalogue status, source status and context-aware detail; reviewed
  evidence metadata was returned as expected.
- The refreshed frontend build passed visual browser verification locally;
  the Playwright suite remains 7/7 after updating its heading/footer selectors.
- Railway staging configuration review: prepared locally; founder-reported
  Free-plan status is not a deployment or health verification.
- Docker and external browser deployment were not required for this milestone;
  the browser suite ran locally against the disposable staging server.

## Founder approval required before online setup

The implementation must stop here until the owner chooses and authorises the
following external decisions:

1. Confirm the BStudioB-owned Railway staging project/account and persistent
   volume arrangement; no personal Railway project is approved for production.
2. DNS and TLS creation for the chosen BStudioB subdomain, such as
   `provisioning.bstudiob.co.uk`.
3. An approved product catalogue source, including provider/affiliate terms,
   permitted fields, refresh frequency and attribution requirements.
4. The operator identity/authentication provider and secret-injection method.
   The current bearer token is suitable for local/staging control only.
5. The production data boundary: managed database, shared cache, background
   worker, backups, logs, metrics and alerting.
6. Confirmation of the intended licence/IP arrangement for public or
   third-party hosting.
7. Approval of one or more permitted product/price providers, including API or
   affiliate terms, attribution, refresh cadence, currency/tax/delivery
   treatment and the credentials/worker arrangement needed to populate
   `device_offers`. Until this is approved and populated, current vendor price
   comparison is not complete.

No DNS, hosting account, provider integration, credential, payment, legal
acceptance or public deployment has been made by this work.

## Data-backed comparison and deployment alignment (2026-09-01)

- Added a read-only `data_quality` summary to
  `/api/v1/catalogue/status`, including release gates, coverage counts and
  blocking issues. The React browse view now shows the same evidence coverage
  in plain English.
- The live catalogue was checked after the Render instance cold-started: it
  returned 24 products, 24 current observed offers and 24 images, but one
  vendor per product, 0/24 model-linked security records and 0/24 sourced
  benchmark records. Security and performance ratings remain withheld.
- Added `CATALOGUE_DATA_QUALITY.md` with the exact release gates and the
  operator enrichment path for offers, benchmarks, security evidence and
  support lifecycle records. No fabricated scores, prices or evidence were
  added.
- The Render blueprint now declares `autoDeploy: true` and
  `ENABLE_LIVE_SCRAPING: "false"`. The existing Render dashboard displays
  Auto-Deploy as `On Commit`. The pushed commit did not appear as an automatic
  deploy, so the verified head was deployed once using Render's “Deploy latest
  commit” action; Render reports commit `f9cb79c` live and the hosted browser
  check shows the new evidence panel and product cards. The auto-deploy
  webhook/trigger path is therefore configured but not independently proven.
- The live service currently reports `retailer_observation_enabled: true` and
  `live_data_required: false`, while the repository blueprint specifies the
  safer defaults `false` and `true`. Reconcile those existing Render
  environment values deliberately before widening access; this was not
  changed through the dashboard in this pass.
- Local verification for this pass: backend tests 33/33, frontend contract
  tests 3/3, Vite production build passed, Python compilation passed and
  `git diff --check` passed. The root-level `npm test` command is not defined;
  the correct command is `cd frontend && npm test`.

## Full-completion implementation pass (2026-08-26)

Implemented locally:

- Production defaults no longer bootstrap CSV, scraper or fallback data. The
  opt-in `ALLOW_SAMPLE_DATA=true` path is explicitly labelled as a local
  fixture; the default API returns an empty/unavailable catalogue until an
  approved feed is imported.
- Added `/readyz`, catalogue state (`empty`, `unavailable`, `sample`, `stale`,
  `partial`, `current`), current-offer counts, evidence coverage and provider
  descriptors to the versioned API.
- Added additive SQLite migrations for canonical product identity, provider
  offers, benchmark evidence, security evidence, support lifecycle and provider
  run records. Expired offers are excluded from current ranking and known
  total cost is the primary offer sort key.
- Added disabled-by-default provider contracts and worker boundaries for
  Icecat, affiliate/marketplace feeds, vulnerability evidence, manufacturer
  advisories and benchmark sources. No network adapter or credential value was
  added.
- React now labels evidence/freshness state, removes the hard-coded hero score,
  avoids showing catalogue prices as live prices, displays current vendor
  offers by total-known price, and calls out incomplete delivery data and
  affiliate/sponsored disclosures.
- Added `PROVIDER_INTEGRATION_PLAN.md`, `DATA_PROVENANCE_AND_SCORING.md` and
  `LIVE_CATALOGUE_OPERATIONS.md`; updated the architecture and environment
  contract.

Remaining blockers are external: provider terms/API approvals and credentials,
real permitted catalogue and offer data, managed durable storage, operator
authentication/roles, monitoring/backups, and hosted verification. The local
implementation is not production-ready and has not been deployed.

## Recommended next sequence after approval

The detailed decision matrix and safe local sequence are recorded in
[`BStudioB-HOSTING-APPROVAL-PLAN.md`](BStudioB-HOSTING-APPROVAL-PLAN.md).
The prepared host and DNS sheets are intentionally names-only and unapplied.
The Railway route is documented in
[`STAGING_RAILWAY_RUNBOOK.md`](STAGING_RAILWAY_RUNBOOK.md), but has not been
deployed.

1. Keep the separate Render Free service as the no-cost staging route. Do not
   treat it as production, add personal data, or enable mutation/operator
   controls.
2. Import a reviewed, permitted sample feed and verify freshness, attribution,
   stale-data behavior and operator audit logs.
3. Complete HTTPS, proxy, backup/restore and failure-mode checks; the local
   browser suite is now green, but hosted verification remains outstanding.
4. Select and migrate from SQLite before multi-worker production traffic.
5. Deploy the static showcase separately and only then consider a staged
   interactive subdomain rollout.
6. Import a reviewed live catalogue with vendor offers, verify freshness and
   stale-price behavior, then re-run the hosted browser and API acceptance
   checks before widening access.

## Bounded live retailer catalogue implementation (2026-08-26)

Implemented and locally verified:

- Replaced the disconnected legacy price path with a bounded staging-only
  retailer observation collector for fixed Amazon UK and John Lewis HTTPS
  search pages. Currys remains excluded because it rejects the bounded request;
  no bypass is attempted.
- Modernised Amazon title, decimal price, canonical product URL and explicit
  specification parsing; added deterministic John Lewis card parsing.
- Empty databases now populate from current observations when
  `ENABLE_LIVE_SCRAPING=true`, then refresh on a bounded background interval.
  Failed runs preserve the last catalogue.
- Observation records carry a 12-hour expiry, low-confidence `observed` state,
  source URL, condition, checked time and a prominent verify-on-retailer
  disclaimer. Retailer product-card images are retained only from explicit
  Amazon/John Lewis CDN hosts and served through the bounded same-origin image
  proxy; failed or missing images are labelled unavailable. Invented
  benchmark/security evidence is not stored.
- Public search and current-price endpoints now read the cached database only;
  they do not turn user input into outbound fetches. Offers are ordered by total
  known price.
- Local live bootstrap returned 24 current products/offers across laptop,
  tablet and desktop categories. The deterministic backend suite passes 13/13,
  frontend contract tests 3/3, Vite production build passes, Playwright passes
  8/8, Python compilation passes and `git diff --check` passes.

This mode is useful staging data, not a retailer-authorised API feed or a claim
of production readiness. Managed durable storage, formal retailer/provider
terms, real benchmark and vulnerability evidence, operator OIDC/roles, backups
and monitoring remain separate production gates.

## Security and result-integrity remediation (2026-08-26)

- Completed a standard repository security assessment covering the Flask/React
  request paths, catalogue ingestion, retailer observations, generated scripts,
  persistence and container boundary.
- Evidence-gated live ratings now show `Not rated` instead of turning retailer
  titles or unknown specifications into security/performance numbers.
- Retired render-on-read Graphviz detail handling, moved catalogue pagination
  ahead of evidence enrichment, bounded rate-limit state, constrained generated
  scripts and added strict feed date/evidence validation.
- Added partial-refresh preservation and non-root deterministic container builds.
- Backend tests pass 16/16, frontend contracts 3/3, Playwright passes 8/8,
  production frontend build and Python compilation pass, and Python/JavaScript
  runtime dependency audits report no known vulnerabilities.
- The historical anonymous-read pilot was staging-grade and has since been
  replaced in the current local branch by the entitlement boundary documented
  above. It remains un-deployed pending the release gates in
  `SECURITY_ASSESSMENT.md`.

## Catalogue evidence completion pass (2026-08-27)

Implemented locally:

- Added read-only catalogue profiling for identity completeness, source
  attribution, current offers, vendor diversity, image licensing, OS coverage,
  benchmark coverage, model-linked security evidence and support lifecycle.
- Added strict importer checks for duplicate product identities, timezone-aware
  evidence dates, future-dated records, support/product OS mismatches and
  inconsistent item-plus-delivery totals.
- Added `DATA_ACQUISITION_RUNBOOK.md` with the source-by-source activation
  boundary and the exact operator import/profile commands.
- Added deterministic quality-profile tests covering incomplete schema,
  evidence coverage and the multi-vendor gate.

This pass does not create or invent live catalogue records. The current hosted
catalogue still requires approved product/offer sources, benchmark licences or
controlled measurements, manufacturer support records, and model-matched
security evidence before ratings can be published. Amazon and eBay access also
requires their account/API approval; credentials must be supplied by the owner
through the host environment when that gate is approved. Retailer scraping
remains disabled by default.

## Optional provider adapters (2026-08-28)

Implemented locally:

- Added an opt-in SerpApi Amazon UK adapter for bounded structured search
  results, prices, links and provider-returned thumbnails. SerpApi's current
  free plan is limited to 250 searches per month; it is not an unlimited free
  catalogue service.
- Added an opt-in eBay Browse adapter using application OAuth and UK
  marketplace filtering. Production Buy API access remains subject to eBay's
  programme and terms.
- Added an opt-in OSV.dev adapter for package vulnerability evidence. OSV
  records are not model-specific hardware evidence and cannot unlock a device
  rating.
- Added `scripts/fetch_provider.py` to create a local, validated review draft;
  it never imports records automatically and does not write provider keys.
- Added names-only host environment entries and provider activation guidance.

Verification completed: Python tests 27/27, frontend contract tests 3/3, Vite
production build, Playwright browser tests 8/8, Python compilation and
`git diff --check`. A live no-key OSV query for Flask 3.1.3 completed and
returned zero matching records. No provider credentials were used, and no
hosting, DNS, publication or deployment changes were made.

The resulting provider drafts still require operator review of identity,
licensing, attribution, currency, delivery, freshness and source terms before
an explicit import. They do not yet provide the complete multi-vendor,
model-linked benchmark, support-lifecycle and security-evidence catalogue.

## Provider configuration preparation (2026-08-28)

Updated `.env.example` and `DEPLOYMENT.md` with the provider settings. Safe
search terms and result limits have non-secret defaults; API keys, client
secrets and Amazon credentials remain blank and approval-gated. No host
environment was changed. `PROVIDER_SYNC_ENABLED` remains false until the
owner completes provider approval and secret entry in the hosting dashboard.

## Free Google Sheets catalogue path (2026-09-01)

Implemented locally:

- Added a read-only published Google Sheets CSV adapter with exact HTTPS host
  allowlisting, no redirects, bounded response bytes, row/column/cell limits,
  UTF-8 CSV parsing and nested offer/evidence JSON columns.
- Added TTL-limited read-through refresh on catalogue reads and a
  bearer-protected `/admin/catalogue/sync-google-sheet` manual refresh route.
- Feed validation completes before atomic SQLite replacement; failed or empty
  refreshes preserve the last good catalogue.
- Added `scripts/sync_google_sheet.py`, a names-only environment contract,
  `catalogue-google-sheet-template.csv` and `GOOGLE_SHEETS_CATALOGUE.md`.

Verification: Python tests 31/31, Python compilation, frontend contract tests
3/3, Vite production build, Playwright browser tests 9/9 and `git diff --check`.
The host URL and automatic sync remain unset. Publishing a catalogue tab makes
that tab public and requires owner approval; no Google Sheet, sharing change or
host environment change was made by this implementation.

## Safe staging completion pass (2026-09-01)

Completed and verified:

- Render staging environment now explicitly sets `ENABLE_LIVE_SCRAPING=false`
  and `LIVE_DATA_REQUIRED=true`. Existing masked variables were preserved and
  no credentials were read or changed.
- The resulting Render rebuild is live on commit `7639897`. The public status
  endpoint reports `live_scraping=false`, `live_data_required=true`, Google
  Sheets sync `succeeded`, 24 products and 24 current observed offers.
- The public quality profile remains correctly `release_ready=false`: there
  are no valid benchmark, model-linked security or support-lifecycle records,
  and no product currently has two current vendors. The UI displays these
  evidence gaps rather than inventing ratings.
- Updated `README.md` to distinguish local/historical walkthrough claims from
  current hosted evidence coverage and to remove unsupported production-latency
  and retailer-authorisation claims.

Render displays Auto-Deploy as `On Commit`, but the repository push did not
automatically create a deployment in this verification pass; the latest
revision was deployed through the Render dashboard. GitHub/Render webhook and
repository permission repair remains an operations task if unattended deploys
are required.

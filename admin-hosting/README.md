# Executive Data Desk (staging)
A separate, nonlinked Firebase Hosting site for controlled data entry for the Dar Al Dawa executive portal. This is **DAD** (not DAD_Sales). The public static demo keeps its existing datasets. No company metrics or accounts are shipped here and, until configured, the desk exposes no sign-in or submission controls.

## Current coverage

- CFO: nine group-level USD measures including consolidated external net revenue, gross profit, EBITDA, operating cash flow, and month-end cash/working capital.
- CEO: 35 numeric KPIs across General Management, Operations, HR, Quality, R&D, BD and IT; no private HR records or names. CFO owns finance inputs; there is no duplicate CEO finance template input.
- CCO: 12 market-coverage-sensitive IMS/TMS aggregate measures. Financial net revenue is distinct from commercial IMS/TMS. Do not paste consolidated totals into IMS/TMS cells. These are not market/SKU/channel import sheets.
- The workbooks contain instructions, settings (period/scenario/scope), downloadable native Excel sheets, highlighted input cells, filters and frozen headers. The importer checks types, periods, units, role ownership, duplicate IDs, and source references. It reads the file locally and blocks formulas, linked workbooks, bad workbook layout and oversized inputs. A selected workbook creates no network write until **Submit private draft** is pressed.
- Existing detailed dashboard models, including SKU/market/channel rows, entity-level P&L and rate tables, consolidation reconciliation, close controls, CapEx projects, targets tied to drill-downs, charts derived from transactions and narrative/risk items, are **not** replaced by aggregate workbook cells. Do not enable real-data overlays in those public dashboards: that requires a separately authorized private report data pipeline with a validated data grain.
- Account access is verified Google login + exact Firebase Authentication uid and email in an active allowlist document. Role controls access and can-upload controls submission. Rule checks (not hidden URLs) protect all data. This URL can reveal only the empty app shell until sign-in. Account administration edits the ACL; it does not create Firebase Auth credentials or email users. A first Google sign-in may register an identity with zero data permissions, which the admin can subsequently grant.
- Admin can see and mark drafts reviewed/returned; an editor can see their role-scoped own drafts. Access revocation takes effect on server requests. Static assets and sheets carry no credentials or data. Do not serve application credentials, ADC or exports under public/.
- Private approved numbers view reads a single immutable publication revision: each role can read its own audience, plus the common finance reference. The finance reference is a server-side projection of CFO consolidated revenue and gross profit (blind to CFO source reference and all other CFO data). Margin calculations must use gross profit divided by net revenue for the same period, not an average of monthly percentages.
- For future dashboard integration, the join key is metric ID + period + scenario + scope + currency + revision (for commercial slices, also coverage). Monetary inputs use full USD. Operating cash flow sums across closed months; available cash uses period end. Never substitute one scope, scenario, coverage or period for another. The newest release pointer controls all audience reads to prevent mixed generations.

## Sandbox validation before deploying anywhere

    node generate-rules.mjs --check
    node tests/logic.mjs

Browser verification (with Playwright, Chromium, and Python openpyxl already installed):

    TMPDIR_WORK="$(mktemp -d)"
    cp -R public/. "$TMPDIR_WORK/"
    node tests/make-fixtures.mjs "$TMPDIR_WORK"
    python tests/fill-fixtures.py "$TMPDIR_WORK"
    python -m http.server 8361 --directory "$TMPDIR_WORK" &
    SERVER_PID=$!
    node tests/browser.cjs "$TMPDIR_WORK/cfo-filled.xlsx"
    kill "$SERVER_PID"

Run the staged Firestore policy cases in a **demo** emulator project before real deployment:

    npm install --no-save firebase @firebase/rules-unit-testing firebase-tools
    npx firebase emulators:exec --only firestore --project demo-dad-executive "node tests/rules.mjs"

The rule-source and browser tests do not substitute for the emulator and real authorized-device sign-in test. At staging, Chromium mock-SDK, workbook round-trips and publication preparation tests passed; emulator/runtime sign-in still must be run where the emulator dependency is available.

## Connect to Firebase only after project and owner are confirmed

1. Use a **dedicated** project/site for these executive reports. Never run this app's deny-by-default rules against a project that hosts another app's collections.
2. Enable Firestore and Google Authentication. Use a Firebase Hosting domain authorized in Authentication. Register a web app for the designated project and fill in the public fields in public/firebase-config.mjs. Web config is not a service-account key.
3. After the owner signs in using the approved Google account, copy the UID/email from Firebase Authentication. In a privileged console, create `executiveAccounts/<owner UID>` with `{email: "<exact verified Google email>", role: "admin", active: true, canUpload: true}`. Only a project administrator should bootstrap an administrator. The browser intentionally cannot create or grant admin roles.
4. Deploy only from this directory to the specifically approved project/site. Review rules, indexes, and hosting configuration first. The DAD GitHub Pages portal need not be deployed from this directory.
5. Attempt direct anonymous reads (must deny), wrong role/UID writes (must deny), create one fake workbook per correct role, verify preview only vs explicit submission, and revoke a test account. Keep production figures out until tests pass. Real data must not go into the public repository/demo.

## Privileged publication (not a UI action)

A reviewed draft is not public and not published. Publication is deliberately a separate privileged operation against the explicitly selected project, using approved Firebase Admin Application Default Credentials. The operator must be authorized by the project owner, provide approved values and draft IDs, and have proper IAM. Never copy signing material into the repo.

The publication plan (local file `release-plan.json`, gitignored) has this shape, with placeholders only:

    {"projectId":"approved-private-project","revision":"2026-10-r1","closedThrough":"2026-10-31","draftIds":{"ceo":"REVIEWED_CEO_ID","cfo":"REVIEWED_CFO_ID","cco":"REVIEWED_CCO_ID"}}

The script checks each specific reviewed draft, row identity/count, actual scenario and same close date. CEO may use that close's fiscal YTD (or calendar quarter-end) while finance and commercial use that closed month. Each card/table still displays its exact reporting period. Canonical finance requires revenue and gross profit. An operator must review source evidence; validation tests shape and scope, not business truth.

    npm install --no-save firebase-admin
    node publish-release.mjs release-plan.json          # validates only, no writes
    node publish-release.mjs release-plan.json --apply  # separately approved publish only

One transaction creates the four audience snapshots and activates one revision pointer; existing revisions are never overwritten and an earlier close cannot supersede a newer one. Draft author and review metadata stay outside published views. No dashboard/UI client, including admin, has rules permission to write release data. These commands were not run against live Firebase.

# Local-account end-to-end tests

Run `npm run test:e2e` against an existing PaNasMs test instance. Set `PANASMS_E2E_URL`, `PANASMS_E2E_USERNAME` and `PANASMS_E2E_PASSWORD` through your shell environment or CI secrets. Use a dedicated local account with panel access. Google sign-in is not used. Install Playwright Chromium with `npx playwright install chromium`, or set `CHROME_PATH` to an installed browser.

Global setup opens the actual login form, submits the local credentials and verifies the returned session identity. It does not inject a fabricated session. The smoke test reloads the profile page and verifies authentication without changing preferences. Global teardown signs out that test session and removes its temporary state file.

Login runs outside recorded tests. Login traces and screenshots are disabled, credentials are never logged, and session state is written with owner-only permissions under the ignored `test-results/.auth` directory. Do not upload that directory. Tracing is disabled for this live-instance suite because traces can contain authenticated traffic. Reports and failure screenshots may contain account information; keep them private. If the process is killed before teardown, remove the ignored state file and revoke the test session before reusing the environment.

This suite checks real login and authenticated reads. Existing `*-browser.mjs` suites exercise failure, destructive-action and recovery scenarios with synthetic APIs. Run those scenarios on disposable fixtures, not a production NAS.

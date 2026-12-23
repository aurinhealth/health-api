# Test runs (rules shared by the test skills)

The skills `test-bezpecnost`, `test-rychlost`, `test-nove-funkce`, `test-celek`, `test-telefon`,
`revize-vzhledu` and `revize-kodu` in `.agents/skills/` run a thorough test or review of Aurin. The owner runs them in Antigravity (Gemini), also as a remote agent in the
cloud, by typing `/test-…`; Claude Code can follow them by reading the file. Every run follows this page
first, then its own skill.

## Hard rules
- **Targets:** only `https://staging.aurin.health` and a local `npm run dev` (`http://localhost:8787`).
  Never aurin.health, petrfitnessdata.eu or any third party (Apple, Google, OpenAI, Whoop, Cloudflare
  dashboard). A request that would reach production is a stop, not a shortcut.
- **No load:** no load tests, no denial of service, no brute force. To show a missing rate limit, at most
  20 requests, a few per second. `scripts/load-test.mjs` runs only from CI; do not start it.
- **Accounts:** only accounts you create on staging. Test sign-in is `sample…@test.aurin.health` (gets the
  sample athlete with data) or another `…@test.aurin.health` address (empty account), with the fixed test
  code. Take the code from the environment variable `AURIN_TEST_CODE` if the project has it, otherwise ask
  the owner to type it (and the `+tag` if the address needs one) in the chat. Never write it into a file,
  a report, a commit or a saved command. If you see data that looks like a real person's,
  stop and report it.
- **Sign-in budget (plan it, it ran out on the first whole-app test):** the e-mail sign-in is limited per
  caller (`START_LIMITS` in `src/email-login.js`: 5 code requests a minute, 30 an hour, 50 a day; the cloud
  workspace shares one address, so earlier runs count too) and each address gets one code a minute. A
  cookie from a sign-in works for the whole run: **sign in once per account, keep the session cookie in a
  shell variable or a temporary file outside the repository, and reuse it for every later call**; never
  sign in again "to be safe". Use at most 4 accounts per run (1 empty new user, 1 `sample…` with data, 1
  more `sample…` only for the cross-account checks, 1 spare) and wait 15 s between sign-ins. Do the
  steps that need a sign-in first and in this order: new user, long-term user, second account, delete
  account (last, only an account you created). On a 429 wait the stated time (at most 2 minutes, once),
  then continue with the sessions you already hold; never retry in a loop, never switch to another
  address to get around the limit.
- **Reuse accounts.** A brand-new account counts against a separate limit (10 an hour, 20 a day per
  network), so do not invent new addresses. The test server keeps its accounts: use the fixed names
  `sample01@test.aurin.health` to `sample04@…` (with data) and `gemini01@…` to `gemini03@…` (empty
  until used) again and again; only the account you delete at the end of a whole-app run is new
  (`del<YYYYMMDD>@test.aurin.health`). Test addresses get a roomier sign-in limit than real ones
  (`TEST_START_LIMITS`), so a run of about 10 sign-ins fits.
- **If a 429 still blocks a step after the one wait:** do not wait for the limit to pass. Run that step
  locally with the same code (verified 2026-12-10: sign-in, `/app/api/today` and the sample data work):
  1. `npm run migrate:local` (builds the empty local database from `staging/schema.sql`, then the migrations).
  2. Write `.dev.vars` (gitignored, never commit it; Claude Code may not read it, so write it whole with a
     shell heredoc, which also replaces an old one) with: `ENVIRONMENT=staging`, `STAGING_TEST_CODE=246810`,
     `APP_ORIGIN=http://localhost:8787`, `OWNER_EMAIL=owner@local.invalid`,
     `SESSION_SECRET=<any 32 characters>`, `CONNECTION_KEY=<any 32 characters>`.
  3. `npm run dev` (http://localhost:8787); wait for "Ready". Every `/auth/*` and `/app/api/*` call needs the
     headers `X-Aurin-Api: 1` and `Origin: http://localhost:8787`.
  4. Sign in as before (`POST /auth/email/start`, then `/auth/email/verify` with code 246810; this local
     code is not the staging one). The local database is empty and has no rate-limit history, so the new
     account limit and the sign-in limits start from zero. AI calls need provider keys the local server
     does not have: the coach chat cannot run locally, so say so under "Co jsem nemohl ověřit".
  Say in the report which steps ran locally and which on staging (if the local sign-in does not work, write
  what failed). Stop the dev server when you are done.
- **AI cost:** at most 10 coach/AI calls per run on staging.
- **Read only:** never edit repository files, commit, push, change secrets, Worker settings or GitHub
  settings. Fixing is a separate task after the owner reads the report.
- **iPhone:** a TestFlight build talks to the live server. Test on the phone only after switching it to the
  test server (Settings → Testing → Server) and only with a test account. The Apple Watch app is not in
  scope unless the owner asks.
- No secrets, tokens, test codes or anyone's health data in the report; redact them (`Bearer ***`).

## Start of every run
1. `git fetch origin` and check out the newest `main` (or the branch or pull request the owner named;
   the app's new design lives on `redesign`). A cloud workspace may start on another branch, so always
   check. Write the commit hash into the report.
2. `npm ci`, then `npm run check`. `npm test` needs `src/private` (the private prompt repository
   aurinhealth/aurin-prompts, gitignored). Only if the owner attached that repository to the project,
   copy it to `src/private`; otherwise say so under "Co jsem nemohl ověřit" instead of failing the run.
3. Check that `https://staging.aurin.health/` answers. If it does not (for example a network limit of the
   cloud workspace), test locally with `npm run migrate:local` and `npm run dev` and say so.
4. If the owner attached or pasted an earlier report of the same type, read it. A finding that is still
   there gets "(opakuje se z <datum>)"; a fixed one is not repeated.
5. Write a short coverage plan (the areas you will go through) before testing, and keep to it.

## What counts as a finding
- A real bug or a real risk, with evidence: code (`file:line` and the quoted line), a request and its
  response from staging (redacted), command output, or a screenshot.
- Not a finding: a new idea, a new feature, a taste preference, "could be nicer", a refactor without a
  bug behind it, a claim you could not support. If nothing survives, write "Nic jsem nenašel" and the
  coverage; that is a good result.
- Severity: **kritické** = data of another user, account takeover, data loss, production at risk, the app
  unusable; **vysoké** = a main flow broken or wrong for many users, a secret exposed, a cost that can run
  away; **střední** = a real bug with a workaround or for a smaller group; **nízké** = a small bug with low
  impact.

## Settled, do not report again
- **Delete account** is `POST /app/api/account/delete` with `{"confirm":"SMAZAT"}` and **export** is
  `GET /app/api/account/export`, the calls the app makes (`APIClient.swift`). Both work without the health
  consent (`health-pause.js`, tests `health-pause.test.mjs`). `DELETE /app/api/account` does not exist; its
  403 `health_consent_required` is not a bug. Withdrawing the consent is `POST /app/api/health-pause`.
- **`Server-Timing` "N queries"** counts statements, not trips to D1 (`trips` is the number of calls). The
  first `sample…` sign-in writes 42 days of sample data in batches of 200 statements, about 12 trips, once
  per test account: not a finding.
- **Local database:** `npm run migrate:local` builds it from `staging/schema.sql` first (fixed 2026-12-10).
- **Sign-in limits and the test-code secret tag:** known and accepted (see "Sign-in budget").

## Disprove pass (before writing the report)
For every finding, try to prove it wrong: re-read the code around it (a guard in the caller, a check in
middleware, an existing index or cache), repeat the request, look for a test that covers it. Drop what
does not survive. Then read the list once more as the critic (`.claude/agents/critic.md`): is the evidence
real, is the severity honest, is the proposal the smallest fix? Mark each finding's confidence.

## Report (in Czech)
Give it in the chat as one Markdown document (an artifact where the tool offers one) named
`test-<typ>-<YYYY-MM-DD>.md`, so the owner can download or copy it. Never commit it or open a pull
request with it; a cloud workspace is deleted after the conversation. Layout:

```
# Test <typ> – <datum>
Commit: <hash> (<branch>) · Cíl: staging | lokálně · Co běželo: <commands, suites, counts>
Shrnutí: <2–3 lines: how many findings by severity, the worst one>

## Nálezy (od nejzávažnějšího)
### 1. <title>
- Závažnost: kritické | vysoké | střední | nízké
- Kde: <file:line, endpoint or screen>
- Důkaz: <quote, redacted request/response, output>
- Jak zopakovat: <steps>
- Návrh: <smallest fix>
- Náročnost: S | M | L
- Jistota: ověřeno na stagingu | ověřeno v kódu | podezření

## Co jsem zkoušel a drží
## Co jsem nemohl ověřit a proč
```

The owner can hand the report to Claude to fix the findings through the usual pull requests.

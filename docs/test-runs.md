# Test runs (rules shared by the test skills)

The skills `test-bezpecnost`, `test-rychlost`, `test-nove-funkce` and `test-celek` in `.claude/skills/`
run a thorough test of Aurin. They work in Claude Code and in Antigravity (Gemini), which loads them
through `.agents/skills.json`. Every run follows this page first, then its own skill.

## Hard rules
- **Targets:** only `https://staging.aurin.health` and a local `npm run dev` (`http://localhost:8787`).
  Never aurin.health, petrfitnessdata.eu or any third party (Apple, Google, OpenAI, Whoop, Cloudflare
  dashboard). A request that would reach production is a stop, not a shortcut.
- **No load:** no load tests, no denial of service, no brute force. To show a missing rate limit, at most
  20 requests, a few per second. `scripts/load-test.mjs` runs only from CI; do not start it.
- **Accounts:** only accounts you create on staging. Test sign-in is `sample…@test.aurin.health` (gets the
  sample athlete with data) or another `…@test.aurin.health` address (empty account), with the fixed test
  code. The owner types the code (and the `+tag` if the address needs one) in the chat; never write it into
  a file, a report, a commit or a command that is saved. If you see data that looks like a real person's,
  stop and report it.
- **AI cost:** at most 10 coach/AI calls per run on staging.
- **Read only:** never edit repository files, commit, push, change secrets, Worker settings or GitHub
  settings. Fixing is a separate task after the owner reads the report.
- **iPhone:** a TestFlight build talks to the live server. Test on the phone only after switching it to the
  test server (Settings → Testing → Server) and only with a test account. The Apple Watch app is not in
  scope unless the owner asks.
- No secrets, tokens, test codes or anyone's health data in the report; redact them (`Bearer ***`).

## Start of every run
1. `git fetch origin` and work on the newest `main` (or the branch or pull request the owner named;
   the app's new design lives on `redesign`). Write the commit hash into the report.
2. `npm ci`, then `npm run check`. `npm test` needs `src/private` (the private prompt repository); when it
   is missing, say so under "Co jsem nemohl ověřit" instead of failing the run.
3. Read the previous reports of the same type in `../testy/` (next to the repository folder). A finding
   that is still there gets "(opakuje se z <datum>)"; a fixed one is not repeated.
4. Write a short coverage plan (the areas you will go through) before testing, and keep to it.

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

## Disprove pass (before writing the report)
For every finding, try to prove it wrong: re-read the code around it (a guard in the caller, a check in
middleware, an existing index or cache), repeat the request, look for a test that covers it. Drop what
does not survive. Then read the list once more as the critic (`.claude/agents/critic.md`): is the evidence
real, is the severity honest, is the proposal the smallest fix? Mark each finding's confidence.

## Report (in Czech)
Save it as `../testy/<YYYY-MM-DD>-<typ>.md` (outside the repository, never committed) and show it in the
chat. Layout:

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

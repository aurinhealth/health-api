---
trigger: model_decision
description: Use when a task needs a review or opinion from an Aurin team role (critic, tester, designer, coach, lawyer, security, performance and cost, monetization, research).
---

# Aurin team roles

The team is described in `docs/ai-team.md`; each role is a file in `.claude/agents/<role>.md`. When a task
needs a role, read its file and review the change as that role (or start a subagent with that file's text
as its instructions). Roles only read and report; they never edit, commit or push.

Required checks from the owner's rules:
- A pull request that changes the server or how data loads: `performance-cost` ("Rychlost a náklady" in the PR).
- A change to AI features, AI limits, the paywall or prices: `monetization-analyst`.
- Security, payments, user data or accounts: `security-red-team` and `privacy-compliance` (result in the PR).
- Before a result goes to the owner or to the App Store: one final check by `critic`.
- Anything a user sees: `qa-tester` as a first-time customer.

-- The history of consents (security test 2026-12-23, P1): user_consents keeps
-- one row per kind with today's state, and giving a consent again overwrites
-- when it was given before and that it was taken back. Every change adds a row
-- here, so what held when can be shown (GDPR art. 7(1)).
-- Written by triggers, so no place that changes user_consents can forget it.
-- action: 'given' or 'withdrawn' ('withdrawn' with no 'given' before it =
-- refused from the start). For 'product_emails' and 'usage', which are no
-- consents (consent.js), it means turned on and turned off.
-- source: 'change' = written as it happened, 'before' = taken from the state
-- kept until this migration (earlier changes of it are not known);
-- 'before_unsure' = a row already withdrawn then: it does not tell a consent
-- given and taken back from one refused twice, so this 'given' proves nothing.
-- Deleted with the account (PERSONAL_TABLES in tenancy.js), never changed.
CREATE TABLE IF NOT EXISTS consent_events (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('given', 'withdrawn')),
  version TEXT NOT NULL,
  at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'change'
);
CREATE INDEX IF NOT EXISTS idx_consent_events_user ON consent_events(user_id);
INSERT INTO consent_events (user_id, kind, action, version, at, source)
SELECT user_id, kind, 'given', version, granted_at, CASE WHEN withdrawn_at IS NULL THEN 'before' ELSE 'before_unsure' END FROM user_consents
WHERE (withdrawn_at IS NULL OR withdrawn_at <> granted_at) AND NOT EXISTS (SELECT 1 FROM consent_events)
UNION ALL
SELECT user_id, kind, 'withdrawn', version, withdrawn_at, 'before' FROM user_consents
WHERE withdrawn_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM consent_events)
ORDER BY 5;
CREATE TRIGGER IF NOT EXISTS consent_events_first
AFTER INSERT ON user_consents
BEGIN INSERT INTO consent_events (user_id, kind, action, version, at) VALUES (NEW.user_id, NEW.kind, CASE WHEN NEW.withdrawn_at IS NULL THEN 'given' ELSE 'withdrawn' END, NEW.version, COALESCE(NEW.withdrawn_at, NEW.granted_at)); END;
CREATE TRIGGER IF NOT EXISTS consent_events_given
AFTER UPDATE ON user_consents
WHEN NEW.withdrawn_at IS NULL AND (OLD.withdrawn_at IS NOT NULL OR NEW.version <> OLD.version)
BEGIN INSERT INTO consent_events (user_id, kind, action, version, at) VALUES (NEW.user_id, NEW.kind, 'given', NEW.version, NEW.granted_at); END;
CREATE TRIGGER IF NOT EXISTS consent_events_withdrawn
AFTER UPDATE ON user_consents
WHEN NEW.withdrawn_at IS NOT NULL AND OLD.withdrawn_at IS NULL
BEGIN INSERT INTO consent_events (user_id, kind, action, version, at) VALUES (NEW.user_id, NEW.kind, 'withdrawn', NEW.version, NEW.withdrawn_at); END;
CREATE TRIGGER IF NOT EXISTS consent_events_fixed
BEFORE UPDATE ON consent_events
BEGIN SELECT RAISE(ABORT, 'The history of consents is never changed'); END;

-- These tables were made only by the first write to them, but Today and the
-- coach read them on every request: on a database where nobody had written one
-- yet, each read failed and broke up the trip it shared with up to 19 others
-- (src/d1-batch.js). Same definitions as in src/ (manual-pairs.js,
-- activity-type.js, activity-energy-choices.js, morning-checkin.js, exercise-feedback.js,
-- day-decision.js).
CREATE TABLE IF NOT EXISTS manual_activity_pairs (user_id INTEGER NOT NULL, planned_id TEXT NOT NULL, activity_id TEXT NOT NULL, date TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, planned_id));
CREATE TABLE IF NOT EXISTS activity_type_overrides (user_id INTEGER NOT NULL, activity_key TEXT NOT NULL, type TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, activity_key));
CREATE TABLE IF NOT EXISTS activity_energy_choices (user_id INTEGER NOT NULL, activity_id TEXT NOT NULL, date TEXT NOT NULL, choice TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, activity_id));
CREATE TABLE IF NOT EXISTS morning_checkins (user_id INTEGER NOT NULL, date TEXT NOT NULL, feeling TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, date));
CREATE TABLE IF NOT EXISTS workout_ratings (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, session_id TEXT NOT NULL, sport TEXT NOT NULL, rating TEXT NOT NULL, note TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, workout_date, session_id));
CREATE TABLE IF NOT EXISTS day_decisions (user_id INTEGER NOT NULL, date TEXT NOT NULL, decision_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, date));

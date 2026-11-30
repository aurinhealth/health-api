-- The cable ratio a set was done on (1 = full stack, 2 = half: a double
-- pulley) and the place (training.places id), so weights convert between
-- cable machines (strength-history.js cableUnits). NULL = not known.
ALTER TABLE strength_sets ADD COLUMN cable_ratio REAL;
ALTER TABLE strength_sets ADD COLUMN place_id TEXT;

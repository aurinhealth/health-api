-- Shared meal-plan households (linked Aurin partners) and cross-device
-- shopping/Reminders state. Stored in the central database so users assigned
-- to different user-data shards can share without cross-shard queries.

CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  cook_days_json TEXT,
  cook_moves_json TEXT,
  reminders_owner_user_id INTEGER,
  reminders_owner_device TEXT,
  reminders_owner_device_id TEXT,
  reminders_map_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS household_members (
  household_id TEXT NOT NULL,
  user_id INTEGER NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  share_avoid INTEGER NOT NULL DEFAULT 0,
  diet_eating TEXT,
  diet_avoid_json TEXT,
  diet_style TEXT,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (household_id, user_id)
);

CREATE TABLE IF NOT EXISTS household_invites (
  token TEXT PRIMARY KEY,
  inviter_user_id INTEGER NOT NULL,
  inviter_name TEXT NOT NULL,
  household_id TEXT,
  seed_plans_json TEXT,
  expires_at TEXT NOT NULL,
  used_by INTEGER,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS household_meal_plans (
  household_id TEXT NOT NULL,
  start TEXT NOT NULL,
  meal TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  updated_by INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (household_id, start, meal)
);

CREATE TABLE IF NOT EXISTS household_portions (
  household_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  meal TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  base_factor REAL NOT NULL DEFAULT 1.0,
  carb_factor REAL NOT NULL DEFAULT 1.0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (household_id, user_id, date, meal)
);

CREATE TABLE IF NOT EXISTS household_shopping_state (
  scope_key TEXT NOT NULL,
  shopping_key TEXT NOT NULL,
  ingredient_key TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  have_grams REAL NOT NULL DEFAULT 0,
  updated_by INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope_key, shopping_key, ingredient_key)
);

CREATE INDEX IF NOT EXISTS idx_household_invites_inviter ON household_invites(inviter_user_id);
CREATE INDEX IF NOT EXISTS idx_household_portions_date ON household_portions(household_id, date);
CREATE INDEX IF NOT EXISTS idx_household_shopping_updated ON household_shopping_state(scope_key, updated_at);

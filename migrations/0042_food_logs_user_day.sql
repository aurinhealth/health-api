-- The food logged by one user over a few days (index.js loggedKcalBefore for
-- the deficit stops, foodLogForDate) filtered by user_id and consumed_date, but
-- the only index was (consumed_date, consumed_at): each read went through
-- every user's rows of those days. With it the query seeks the user's days.
CREATE INDEX IF NOT EXISTS idx_food_logs_user_day ON food_logs(user_id, consumed_date);

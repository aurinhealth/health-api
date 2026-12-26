// Saves the user's profile (row 1 of dashboard_profile) built from the saved
// one. The whole profile is one JSON, so two saves at once (two phones, a
// coach's card) could undo each other. The write goes through only when the
// row is still the one the change was made from; otherwise the change is made
// again on the newer row.
import { L } from './lang.js';

const READ = 'SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1';
const SAVE = 'INSERT INTO dashboard_profile(user_id,id,profile_json) VALUES(?,1,?) ON CONFLICT(user_id,id) DO UPDATE SET profile_json=excluded.profile_json WHERE dashboard_profile.profile_json IS ?';
const TRIES = 5;

// change(saved) gets the saved profile (null for a new user) and returns the
// profile to save, or nothing to leave it as it is. It can run more than once.
// Returns the profile as it is now.
export async function updateProfile(db, userId, change) {
  for (let i = 0; i < TRIES; i++) {
    const row = await db.prepare(READ).bind(userId).first(), saved = row ? JSON.parse(row.profile_json) : null;
    const next = await change(saved);
    if (!next) return saved;
    const done = await db.prepare(SAVE).bind(userId, JSON.stringify(next), row?.profile_json ?? null).run();
    if (done?.meta?.changes !== 0) return next;
  }
  throw new Error(L('Profil se teď nepodařilo uložit. Zkus to znovu.', "Your profile couldn't be saved. Try again."));
}

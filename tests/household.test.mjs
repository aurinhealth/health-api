import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { withLang } from '../src/lang.js';
import { scopedDb, PERSONAL_TABLES } from '../src/tenancy.js';
import { routedUserDb } from '../src/user-data-routing.js';
import { handleRecipesApi, recipeIndex, saveMealPlan } from '../src/recipes.js';
import { planMeals } from '../src/meal-plan.js';
import {
  handleHouseholdApi,
  publicHouseholdInvitePage,
  getUserHouseholdContext,
  syncMemberDiet,
  combinedHouseholdDiet,
  householdMealPlan,
  saveHouseholdMealPlan,
  saveHouseholdPortions,
  loadPartnerPortions,
  cleanupUserHousehold,
  pauseUserHousehold,
  cleanExtraExclude,
  forgetExpiredInvites
} from '../src/household.js';
import { build } from '../scripts/build-recipes.mjs';
import { localToday } from '../src/user-time.js';

// Today and later: only a running plan is carried into a household.
const DAY = localToday();
const migrationSql = readFileSync(new URL('../migrations/0045_households.sql', import.meta.url), 'utf8');
const consentsSql = readFileSync(new URL('../migrations/0013_cookbook_and_consents.sql', import.meta.url), 'utf8');
const schemaSql = readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8');

function setupEnv() {
  const core = createD1();
  core.sqlite.exec(schemaSql);
  core.sqlite.exec(migrationSql);
  core.sqlite.exec(consentsSql);
  core.sqlite.prepare("INSERT INTO users(id, email, name) VALUES(10, 'petr@example.test', 'Petr'), (20, 'marie@example.test', 'Marie'), (30, 'other@example.test', 'Other')").run();
  core.sqlite.prepare("INSERT INTO dashboard_profile(user_id, id, profile_json) VALUES(10, 1, ?)").run(JSON.stringify({
    displayName: 'Petr', dietEating: 'everything', dietAvoid: ['mushrooms'], dietStyle: 'balanced', cookDays: [3, 6]
  }));
  core.sqlite.prepare("INSERT INTO dashboard_profile(user_id, id, profile_json) VALUES(20, 1, ?)").run(JSON.stringify({
    displayName: 'Marie', dietEating: 'vegetarian', dietAvoid: ['peanuts'], dietStyle: 'balanced', cookDays: [0, 2, 4]
  }));
  core.sqlite.prepare("INSERT INTO dashboard_profile(user_id, id, profile_json) VALUES(30, 1, ?)").run(JSON.stringify({
    displayName: 'Other', dietEating: 'everything', dietAvoid: []
  }));
  return core;
}

const makeEnv = (core, userId) => ({
  RECIPES_ENABLED: 'true',
  DB: scopedDb(core, userId),
  RAW_DB: core,
  USER_ID: userId,
  USER_EMAIL: `u${userId}@example.test`
});

async function api(env, method, path, body = null, { origin = 'https://aurin.health', lang = 'cs', databaseForUser = null } = {}) {
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { Origin: origin } : {}) };
  const req = new Request('https://aurin.health' + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  return withLang(lang, () => handleHouseholdApi(req, env, new URL(req.url), { signedIn: true, user: { id: env.USER_ID } }, { databaseForUser }));
}

function recipeEnv() {
  const mk = (id, o = {}) => ({
    id, region: 'intl', slot: 'lunch', title: { cs: `Jídlo ${id}`, en: `Meal ${id}` },
    diet: { eating: 'everything', keto: false, lower_carb: false },
    allergens: [], total_min: 20, difficulty: 1, cuisine: 'czech', fridgeDays: 4, freezer: false,
    components: [{ role: 'carb', items: [{ k: 'usda_sr_legacy:168877', grams: 75, display: { cs: 'rýže 75 g', en: '75 g rice' } }] }],
    nutrition_per_serving: { kcal: 500, protein: 30, carbs: 70, fat: 10 },
    phases: [{ steps: { cs: ['Uvař.'], en: ['Cook.'] } }], ...o
  });
  const b = build([
    mk('meat1', { diet: { eating: 'everything', keto: false, lower_carb: false } }),
    mk('veg_peanut', { diet: { eating: 'vegetarian', keto: false, lower_carb: false }, allergens: ['peanuts'] }),
    mk('veg_mush', { diet: { eating: 'vegetarian', keto: false, lower_carb: false }, components: [{ role: 'protein', items: [{ untracked: { cs: 'houby', en: 'mushrooms' }, grams: 50, display: { cs: 'houby', en: 'mushrooms' } }] }] }),
    mk('veg_ok1', { diet: { eating: 'vegetarian', keto: false, lower_carb: false } }),
    mk('veg_ok2', { diet: { eating: 'vegan', keto: false, lower_carb: false }, allergens: ['gluten'] }),
    mk('b_ok', { slot: 'breakfast', fridgeDays: 0, diet: { eating: 'vegan', keto: false, lower_carb: false } })
  ]);
  const files = {
    'recipes/current.json': JSON.stringify({ format: 1, version: b.version }),
    [`recipes/${b.version}/index.json`]: JSON.stringify(b.index),
    [`recipes/${b.version}/details.txt`]: b.details
  };
  return {
    RECIPES_ENABLED: 'true',
    FOOD_CATALOG_R2: {
      async get(key, opts) {
        if (!(key in files)) return null;
        let text = files[key];
        if (opts?.range) text = Buffer.from(text).subarray(opts.range.offset, opts.range.offset + opts.range.length).toString();
        return { json: async () => JSON.parse(text), text: async () => text };
      }
    }
  };
}

test('invite flow: create, preview, self-reject, accept, already-in-household 409, equal rights, disconnect GDPR cleanup', async () => {
  const core = setupEnv();
  const petr = makeEnv(core, 10), marie = makeEnv(core, 20), other = makeEnv(core, 30);

  // Seed a pre-existing meal_plan row on Petr's account before linking.
  await saveMealPlan(petr.DB, 10, DAY, { lunch: 'veg_ok1' });

  // Create invite.
  const invRes = await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Petr' });
  assert.equal(invRes.status, 200);
  const inv = await invRes.json();
  assert.match(inv.token, /^[A-Za-z0-9_-]{10,32}$/);
  assert.equal(inv.url, `https://aurin.health/h/${inv.token}`);

  // Preview invite for Marie vs self.
  const previewMarie = await (await api(marie, 'GET', `/app/api/household/invite/${inv.token}`)).json();
  assert.deepEqual({ valid: previewMarie.valid, inviterName: previewMarie.inviterName, isSelf: previewMarie.isSelf }, { valid: true, inviterName: 'Petr', isSelf: false });
  const previewSelf = await (await api(petr, 'GET', `/app/api/household/invite/${inv.token}`)).json();
  assert.equal(previewSelf.isSelf, true);

  // Self-accept rejected.
  assert.equal((await api(petr, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token })).status, 400);

  // Cross-origin CSRF rejected.
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token }, { origin: 'https://evil.test' })).status, 403);

  // Marie accepts without sharing her avoid list.
  const accRes = await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token, name: 'Marie', shareAvoid: false });
  assert.equal(accRes.status, 200);
  const acc = await accRes.json();
  assert.deepEqual(acc.household.cookDays, [3, 6]);
  assert.equal(acc.household.partners[0].name, 'Petr');
  assert.equal(acc.household.partners[0].avoid, null, 'partner avoid stays hidden unless shareAvoid=true');

  // Reusing consumed invite is rejected.
  assert.equal((await api(other, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token })).status, 404);

  // Petr sees Marie without her avoid list while shareAvoid=false, and her pre-seeded meal plan carried over.
  const petrHh = await (await api(petr, 'GET', '/app/api/household')).json();
  assert.equal(petrHh.household.partners[0].name, 'Marie');
  assert.equal(petrHh.household.partners[0].avoid, null);
  const sharedPlans = await householdMealPlan(core, petrHh.household.id, DAY);
  assert.equal(sharedPlans.lunch, 'veg_ok1');

  // Marie turns on shareAvoid and updates cookDays equally (no admin).
  const patchRes = await api(marie, 'PATCH', '/app/api/household/me', { shareAvoid: true, cookDays: [6, 6, 9] });
  assert.equal(patchRes.status, 200);
  assert.deepEqual((await patchRes.json()).household.cookDays, [6]);
  const petrAfter = await (await api(petr, 'GET', '/app/api/household')).json();
  assert.deepEqual(petrAfter.household.partners[0].avoid, ['peanuts']);
  assert.deepEqual(petrAfter.household.cookDays, [6]);

  // Already in a household cannot accept another invite (409).
  const otherInv = await (await api(other, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Other' })).json();
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: otherInv.token })).status, 409);

  // Disconnect deletes household & all shared rows (GDPR Art. 17).
  const delRes = await api(marie, 'DELETE', '/app/api/household');
  assert.equal(delRes.status, 200);
  assert.equal(await getUserHouseholdContext(core, 10), null);
  assert.equal(await getUserHouseholdContext(core, 20), null);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM households').get().n, 0);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_members').get().n, 0);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_meal_plans').get().n, 0);
});

test('shared plan: silent combined diet/avoid, consistent picks, shared Swap via recipes API, portions & extraExclude', async () => {
  const core = setupEnv();
  const rEnv = recipeEnv();
  const petr = { ...makeEnv(core, 10), ...rEnv };
  const marie = { ...makeEnv(core, 20), ...rEnv };

  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Petr' })).json();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token, name: 'Marie', shareAvoid: false });

  const ctxPetr = await getUserHouseholdContext(core, 10);
  // Marie is vegetarian + avoids peanuts (not shared); Petr eats everything + avoids mushrooms; plus non-Aurin child avoids gluten transiently.
  const combined = combinedHouseholdDiet(ctxPetr, { dietEating: 'everything', dietAvoid: ['mushrooms'] }, ['gluten']);
  assert.equal(combined.diet, 'vegetarian');
  assert.ok(combined.exclude.includes('mushrooms'));
  assert.ok(combined.exclude.includes('peanuts'));
  assert.ok(combined.exclude.includes('gluten'));

  // Clean extraExclude caps and rejects bad tokens.
  assert.deepEqual(cleanExtraExclude('Gluten, pOrk, bad token!, usda_sr_legacy:123'), ['gluten', 'pork', 'usda_sr_legacy:123']);

  const index = await recipeIndex(rEnv.FOOD_CATALOG_R2);
  // Only veg_ok1 fits vegetarian + no peanuts + no mushrooms + no gluten!
  const foodPetr = { date: DAY, meals: [{ type: 'breakfast', suggestion: { kcal: 400 } }, { type: 'lunch', suggestion: { kcal: 700, carbs: 100 } }] };
  const fresh = planMeals(index, foodPetr, { diet: combined.diet, exclude: combined.exclude, seed: `household:${ctxPetr.id}`, date: DAY, often: 'twice', stored: {} });
  assert.equal(foodPetr.meals[1].recipe.id, 'veg_ok1');
  await saveHouseholdMealPlan(core, ctxPetr.id, DAY, fresh, 10);

  // Store privacy-minimal portions for Petr and load them for Marie.
  await saveHouseholdPortions(core, ctxPetr.id, 10, [{ date: DAY, meal: 'lunch', recipeId: 'veg_ok1', baseFactor: 1, carbFactor: 1.4 }]);
  const partnerPortions = await loadPartnerPortions(core, ctxPetr.id, 20, DAY, DAY);
  assert.deepEqual(partnerPortions.get(`${DAY}:lunch`).get(10), { recipeId: 'veg_ok1', base: 1, carb: 1.4 });

  // Marie Swaps lunch via PUT /app/api/recipes/plan; Petr immediately sees the swapped dish.
  const swapReq = new Request('https://aurin.health/app/api/recipes/plan', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: 'https://aurin.health' },
    body: JSON.stringify({ start: DAY, meal: 'lunch', id: 'veg_ok2' })
  });
  const swapRes = await withLang('cs', () => handleRecipesApi(swapReq, marie, new URL(swapReq.url), { signedIn: true }));
  assert.equal(swapRes.status, 200);
  assert.equal((await householdMealPlan(core, ctxPetr.id, DAY)).lunch, 'veg_ok2');
});

test('shopping state & single-device Reminders ownership work for both linked households and solo users', async () => {
  const core = setupEnv();
  const petr = makeEnv(core, 10), marie = makeEnv(core, 20);

  // Solo user shopping state + remindersMap persistence.
  const soloPut = await api(petr, 'PUT', '/app/api/household/shopping-state', {
    shoppingKey: 'a1,b2',
    updates: [{ key: 'usda_sr_legacy:168877', checked: false, haveGrams: 400 }, { key: 'u:garlic', checked: true, haveGrams: 0 }]
  });
  assert.equal(soloPut.status, 200);
  const soloState = await soloPut.json();
  assert.deepEqual(soloState.checked, ['u:garlic']);
  assert.deepEqual(soloState.haveGrams, { 'usda_sr_legacy:168877': 400 });

  await api(petr, 'PUT', '/app/api/household/reminders-owner', {
    deviceId: 'dev-petr', deviceName: "Petr's iPhone", remindersMap: { 'usda_sr_legacy:168877': 'ext-1' }
  });
  const soloRead = await (await api(petr, 'GET', '/app/api/household/shopping-state?key=a1,b2')).json();
  assert.deepEqual(soloRead.remindersMap, { 'usda_sr_legacy:168877': 'ext-1' });

  // Link Petr & Marie; linked household shares shopping state and single Reminders owner.
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Petr' })).json();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token, name: 'Marie' });

  await api(petr, 'PUT', '/app/api/household/reminders-owner', {
    deviceId: 'dev-petr', deviceName: "Petr's iPhone", remindersMap: { 'usda_sr_legacy:168877': 'ext-hh-1' }
  });
  await api(marie, 'PUT', '/app/api/household/shopping-state', {
    shoppingKey: 'veg_ok1',
    updates: [{ key: 'usda_sr_legacy:168877', checked: true, haveGrams: 250 }]
  });
  const petrState = await (await api(petr, 'GET', '/app/api/household/shopping-state?key=veg_ok1')).json();
  assert.deepEqual(petrState.checked, ['usda_sr_legacy:168877']);
  assert.deepEqual(petrState.haveGrams, { 'usda_sr_legacy:168877': 250 });
  assert.equal(petrState.remindersOwner.deviceName, "Petr's iPhone");
  assert.deepEqual(petrState.remindersMap, { 'usda_sr_legacy:168877': 'ext-hh-1' });
});

test('public /h/<token> invite page renders HTML with Universal Link fallback and 404 when invalid/used', async () => {
  const core = setupEnv();
  const petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Petr' })).json();

  const okRes = await publicHouseholdInvitePage(new Request(`https://aurin.health/h/${inv.token}`, { headers: { 'Accept-Language': 'cs' } }), core, new URL(`https://aurin.health/h/${inv.token}`), { APP_STORE_ID: '123456789' });
  assert.equal(okRes.status, 200);
  const html = await okRes.text();
  assert.match(html, new RegExp(`aurin://open/household/${inv.token}`));
  assert.match(html, /apple-itunes-app/);

  const missing = await publicHouseholdInvitePage(new Request('https://aurin.health/h/NonExistentToken1'), core, new URL('https://aurin.health/h/NonExistentToken1'));
  assert.equal(missing.status, 404);

  // Used token becomes 404.
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token, name: 'Marie' });
  const usedRes = await publicHouseholdInvitePage(new Request(`https://aurin.health/h/${inv.token}`), core, new URL(`https://aurin.health/h/${inv.token}`));
  assert.equal(usedRes.status, 404);
});

test('health pause leaves the household; account deletion and cross-shard routing work cleanly', async () => {
  const core = setupEnv();
  const shard = createD1();
  shard.sqlite.exec(readFileSync(new URL('../staging/user-data-shard.sql', import.meta.url), 'utf8'));
  const routed = routedUserDb(core, shard, PERSONAL_TABLES, core);
  const petr = { ...makeEnv(core, 10), DB: scopedDb(routed, 10), RAW_DB: core };
  const marie = makeEnv(core, 20);
  // Petr's profile lives in his own database, not in the central one.
  core.sqlite.exec('DELETE FROM dashboard_profile WHERE user_id = 10');
  shard.sqlite.exec(core.sqlite.prepare("SELECT sql FROM sqlite_master WHERE name = 'dashboard_profile'").get().sql);
  shard.sqlite.prepare("INSERT INTO dashboard_profile(user_id, id, profile_json) VALUES(10, 1, ?)").run(JSON.stringify({ dietAvoid: ['milk'], cookDays: [2] }));

  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Petr' })).json();
  const accepted = { avoidConsent: true, token: inv.token, name: 'Marie', shareAvoid: true };
  // His list can't be read: nobody is linked and the invite still works.
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', accepted, { databaseForUser: async () => { throw new Error('down'); } })).status, 503);
  assert.equal(await getUserHouseholdContext(core, 20), null);
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', accepted, { databaseForUser: async id => id === 10 ? routed : core })).status, 200);
  const ctx = await getUserHouseholdContext(core, 10);
  assert.deepEqual(ctx.me.dietAvoid, ['milk']);
  await syncMemberDiet(core, ctx, 10, { dietEating: 'everything', dietAvoid: ['gluten'], dietStyle: 'balanced' });
  await saveHouseholdPortions(core, ctx.id, 10, [{ date: DAY, meal: 'lunch', recipeId: 'veg_ok1', baseFactor: 1, carbFactor: 1.5 }]);

  // Pausing health data withdraws the consent: the household of two ends, with everything it kept.
  await pauseUserHousehold(core, 10);
  assert.equal(await getUserHouseholdContext(core, 20), null);
  for (const table of ['households', 'household_members', 'household_portions', 'household_invites']) assert.equal(core.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
  assert.ok(core.sqlite.prepare("SELECT withdrawn_at FROM user_consents WHERE user_id = 10 AND kind = 'household'").get().withdrawn_at);
  assert.equal(core.sqlite.prepare("SELECT withdrawn_at FROM user_consents WHERE user_id = 20 AND kind = 'household'").get().withdrawn_at, null);

  // Deleting an account without a household is fine too.
  await cleanupUserHousehold(core, 10);
});

test('nobody is linked without both consents, and an invite never holds what the inviter does not eat', async () => {
  const core = setupEnv();
  const petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  const consent = id => core.sqlite.prepare("SELECT version, withdrawn_at FROM user_consents WHERE user_id = ? AND kind = 'household'").get(id);

  const refused = await api(petr, 'POST', '/app/api/household/invite', { name: 'Petr' });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).status, 'household_consent_required');
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_invites').get().n, 0);

  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true, name: 'Petr' })).json();
  assert.ok(consent(10).version);
  assert.doesNotMatch(core.sqlite.prepare('SELECT seed_plans_json AS seed FROM household_invites').get().seed, /mushrooms|diet/);

  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { token: inv.token, name: 'Marie' })).status, 400);
  assert.equal(consent(20), undefined);
  assert.equal(await getUserHouseholdContext(core, 20), null);

  // What the inviter doesn't eat is read at the moment of linking, with a change made since.
  core.sqlite.prepare("UPDATE dashboard_profile SET profile_json = json_set(profile_json, '$.dietAvoid', json('[\"gluten\"]')) WHERE user_id = 10").run();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: true, token: inv.token, name: 'Marie' });
  assert.deepEqual((await getUserHouseholdContext(core, 10)).me.dietAvoid, ['gluten']);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_invites').get().n, 0, 'a used invite is deleted');

  // A cancelled invite takes the consent back, an expired one is deleted.
  await api(marie, 'DELETE', '/app/api/household');
  assert.ok(consent(20).withdrawn_at);
  await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: true });
  assert.equal(consent(10).withdrawn_at, null);
  await forgetExpiredInvites(core, new Date(Date.now() + 8 * 864e5));
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_invites').get().n, 0);
  await api(petr, 'DELETE', '/app/api/household/invite');
  assert.ok(consent(10).withdrawn_at);
});

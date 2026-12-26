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
  forgetExpiredInvites,
  shareSavedDiet,
  HOUSEHOLD_CONSENT_VERSIONS
} from '../src/household.js';
import { build } from '../scripts/build-recipes.mjs';
import { exportAccountStream } from '../src/account-data.js';
import { pauseHealthData, resumeHealth, resumeDone, finishHealthPauses } from '../src/health-pause.js';
import { localToday } from '../src/user-time.js';

// Today and later: only a running plan is carried into a household.
const DAY = localToday();
const AGREED = HOUSEHOLD_CONSENT_VERSIONS[0];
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
  const invRes = await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' });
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
  assert.equal((await api(petr, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token })).status, 400);

  // Cross-origin CSRF rejected.
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token }, { origin: 'https://evil.test' })).status, 403);

  // Marie accepts without sharing her avoid list.
  const accRes = await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token, name: 'Marie', shareAvoid: false });
  assert.equal(accRes.status, 200);
  const acc = await accRes.json();
  assert.deepEqual(acc.household.cookDays, [3, 6]);
  assert.equal(acc.household.partners[0].name, 'Petr');
  assert.equal(acc.household.partners[0].avoid, null, 'partner avoid stays hidden unless shareAvoid=true');

  // Reusing consumed invite is rejected.
  assert.equal((await api(other, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token })).status, 404);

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
  const otherInv = await (await api(other, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Other' })).json();
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: otherInv.token })).status, 409);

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

  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token, name: 'Marie', shareAvoid: false });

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
  await saveHouseholdMealPlan(core, ctxPetr.id, DAY, fresh);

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
    shoppingKey: DAY,
    updates: [{ key: 'usda_sr_legacy:168877', checked: false, haveGrams: 400 }, { key: 'u:garlic', checked: true, haveGrams: 0 }]
  });
  assert.equal(soloPut.status, 200);
  const soloState = await soloPut.json();
  assert.deepEqual(soloState.checked, ['u:garlic']);
  assert.deepEqual(soloState.haveGrams, { 'usda_sr_legacy:168877': 400 });

  await api(petr, 'PUT', '/app/api/household/reminders-owner', {
    deviceId: 'dev-petr', deviceName: "Petr's iPhone", remindersMap: { 'usda_sr_legacy:168877': 'ext-1' }
  });
  const soloRead = await (await api(petr, 'GET', '/app/api/household/shopping-state?key=' + DAY)).json();
  assert.deepEqual(soloRead.remindersMap, { 'usda_sr_legacy:168877': 'ext-1' });

  // Link Petr & Marie; linked household shares shopping state and single Reminders owner.
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token, name: 'Marie' });

  await api(petr, 'PUT', '/app/api/household/reminders-owner', {
    deviceId: 'dev-petr', deviceName: "Petr's iPhone", remindersMap: { 'usda_sr_legacy:168877': 'ext-hh-1' }
  });
  await api(marie, 'PUT', '/app/api/household/shopping-state', {
    shoppingKey: DAY,
    updates: [{ key: 'usda_sr_legacy:168877', checked: true, haveGrams: 250 }]
  });
  const petrState = await (await api(petr, 'GET', '/app/api/household/shopping-state?key=' + DAY)).json();
  assert.deepEqual(petrState.checked, ['usda_sr_legacy:168877']);
  assert.deepEqual(petrState.haveGrams, { 'usda_sr_legacy:168877': 250 });
  assert.equal(petrState.remindersOwner.deviceName, "Petr's iPhone");
  assert.deepEqual(petrState.remindersMap, { 'usda_sr_legacy:168877': 'ext-hh-1' });
});

test('public /h/<token> invite page renders HTML with Universal Link fallback and 404 when invalid/used', async () => {
  const core = setupEnv();
  const petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();

  const okRes = await publicHouseholdInvitePage(new Request(`https://aurin.health/h/${inv.token}`, { headers: { 'Accept-Language': 'cs' } }), core, new URL(`https://aurin.health/h/${inv.token}`), { APP_STORE_ID: '123456789' });
  assert.equal(okRes.status, 200);
  const html = await okRes.text();
  assert.match(html, new RegExp(`aurin://open/household/${inv.token}`));
  assert.match(html, /apple-itunes-app/);

  const missing = await publicHouseholdInvitePage(new Request('https://aurin.health/h/NonExistentToken1'), core, new URL('https://aurin.health/h/NonExistentToken1'));
  assert.equal(missing.status, 404);

  // Used token becomes 404.
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token, name: 'Marie' });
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

  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  const accepted = { avoidConsent: AGREED, token: inv.token, name: 'Marie', shareAvoid: true };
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
  assert.ok(core.sqlite.prepare("SELECT withdrawn_at FROM user_consents WHERE user_id = 20 AND kind = 'household'").get().withdrawn_at, 'nothing is shared any more, so neither consent stays');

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

  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  assert.ok(consent(10).version);
  assert.doesNotMatch(core.sqlite.prepare('SELECT seed_plans_json AS seed FROM household_invites').get().seed, /mushrooms|diet/);

  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { token: inv.token, name: 'Marie' })).status, 400);
  assert.equal(consent(20), undefined);
  assert.equal(await getUserHouseholdContext(core, 20), null);

  // What the inviter doesn't eat is read at the moment of linking, with a change made since.
  core.sqlite.prepare("UPDATE dashboard_profile SET profile_json = json_set(profile_json, '$.dietAvoid', json('[\"gluten\"]')) WHERE user_id = 10").run();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token, name: 'Marie' });
  assert.deepEqual((await getUserHouseholdContext(core, 10)).me.dietAvoid, ['gluten']);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_invites').get().n, 0, 'a used invite is deleted');

  // A cancelled invite takes the consent back, an expired one is deleted.
  await api(marie, 'DELETE', '/app/api/household');
  assert.ok(consent(20).withdrawn_at);
  await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED });
  assert.equal(consent(10).withdrawn_at, null);
  await forgetExpiredInvites(core, new Date(Date.now() + 8 * 864e5));
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_invites').get().n, 0);
  assert.ok(consent(10).withdrawn_at, 'and with it the consent given for it');
  await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED });
  await api(petr, 'DELETE', '/app/api/household/invite');
  assert.ok(consent(10).withdrawn_at);
});

async function linked() {
  const core = setupEnv(), petr = makeEnv(core, 10), marie = makeEnv(core, 20), other = makeEnv(core, 30);
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token, name: 'Marie' })).status, 200);
  return { core, petr, marie, other, id: (await getUserHouseholdContext(core, 10)).id };
}
const count = (core, table) => core.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

test('only two accounts share a plan, and the one who is asked last is refused without a trace', async () => {
  const { core, petr, marie, other } = await linked();
  // Neither of the two can bring in someone the other never agreed to.
  for (const one of [petr, marie]) assert.equal((await api(one, 'POST', '/app/api/household/invite', { avoidConsent: AGREED })).status, 409);
  await api(marie, 'DELETE', '/app/api/household');

  // Two people open the same link at once: one joins, the other gets nothing.
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED })).json();
  const answers = await Promise.all([marie, other].map(one => api(one, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token })));
  assert.equal(answers.filter(a => a.status === 200).length, 1);
  assert.ok(answers.some(a => a.status === 409 || a.status === 404));
  assert.equal(count(core, 'households'), 1);
  assert.equal(count(core, 'household_members'), 2);
});

test('an invite cancelled while it is being accepted links nobody', async () => {
  const core = setupEnv(), petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  const inv = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED })).json();
  const late = async () => { await api(petr, 'DELETE', '/app/api/household/invite'); return core; };
  const answer = await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: inv.token }, { databaseForUser: late });
  assert.equal(answer.status, 404);
  for (const table of ['households', 'household_members']) assert.equal(count(core, table), 0, table);
  assert.equal(core.sqlite.prepare("SELECT COUNT(*) AS n FROM user_consents WHERE kind = 'household' AND withdrawn_at IS NULL").get().n, 0);
});

test('a new allergy in the saved profile is in the shared plan at once', async () => {
  const { core, marie } = await linked();
  await shareSavedDiet(marie, { dietEating: 'vegetarian', dietAvoid: ['peanuts', 'milk'] });
  const petrs = await getUserHouseholdContext(core, 10);
  assert.ok(combinedHouseholdDiet(petrs, {}).exclude.split(',').includes('milk'));
  // Without a household nothing is written.
  await shareSavedDiet(makeEnv(core, 30), { dietAvoid: ['milk'] });
  assert.equal(count(core, 'household_members'), 2);
});

test('disconnecting that fails leaves the plan whole, and a plan made meanwhile writes nothing after it', async () => {
  const { core, petr, id } = await linked();
  await saveHouseholdMealPlan(core, id, DAY, { lunch: 'veg_ok1' });
  const broken = { prepare: sql => core.prepare(sql), batch: async () => { throw new Error('D1_ERROR: network'); } };
  await assert.rejects(cleanupUserHousehold(broken, 10));
  assert.equal(count(core, 'household_members'), 2);
  assert.equal(count(core, 'household_meal_plans'), 1);

  // Turning the recipes off does not lock anyone in.
  assert.equal((await api({ ...petr, RECIPES_ENABLED: '' }, 'DELETE', '/app/api/household')).status, 200);
  await saveHouseholdMealPlan(core, id, DAY, { lunch: 'veg_ok1' }, { overwrite: true });
  await saveHouseholdPortions(core, id, 10, [{ date: DAY, meal: 'lunch', recipeId: 'veg_ok1' }]);
  for (const table of ['households', 'household_members', 'household_meal_plans', 'household_portions']) assert.equal(count(core, table), 0, table);
});

test('the other person gets no account or device id, and the download has the shared plan without their list', async () => {
  const { core, petr, marie, id } = await linked();
  await api(petr, 'PUT', '/app/api/household/reminders-owner', { deviceId: 'dev-petr', deviceName: 'iPhone' });
  await saveHouseholdMealPlan(core, id, DAY, { lunch: 'veg_ok1' });
  await api(marie, 'PUT', '/app/api/household/shopping-state', { shoppingKey: DAY, updates: [{ key: 'u:garlic', checked: true }] });
  const seen = (await (await api(marie, 'GET', '/app/api/household')).json()).household.remindersOwner;
  assert.deepEqual(seen, { mine: false, deviceName: 'iPhone', deviceId: null });
  assert.deepEqual((await (await api(petr, 'GET', '/app/api/household')).json()).household.remindersOwner, { mine: true, deviceName: 'iPhone', deviceId: 'dev-petr' });

  const file = await new Response(exportAccountStream(petr, {})).text(), tables = file.trim().split('\n').slice(1).map(line => JSON.parse(line).table);
  for (const table of ['households', 'household_members', 'household_meal_plans', 'household_shopping_state']) assert.ok(tables.includes(table), table);
  assert.doesNotMatch(file, /peanuts/);
});

test('bad requests are refused: a day far away, a list without end, an empty body', async () => {
  const { petr, core, id } = await linked();
  const rEnv = recipeEnv();
  await saveHouseholdMealPlan(core, id, DAY, { lunch: 'veg_ok1' });
  for (const start of ['9999-12-31', '2026-13-45']) {
    const req = new Request('https://aurin.health/app/api/recipes/plan', { method: 'PUT', headers: { Origin: 'https://aurin.health' }, body: JSON.stringify({ start, meal: 'lunch', id: 'veg_ok2' }) });
    assert.equal((await withLang('en', () => handleRecipesApi(req, { ...petr, ...rEnv }, new URL(req.url), { signedIn: true }))).status, 400, start);
  }
  assert.equal(count(core, 'household_meal_plans'), 1);

  const put = (shoppingKey, updates) => api(petr, 'PUT', '/app/api/household/shopping-state', { shoppingKey, updates });
  assert.equal((await put('made-up', [])).status, 400);
  assert.equal((await put(DAY, [{ key: 'constructor', checked: true }])).status, 200);
  const statuses = [];
  for (let page = 0; page < 5; page++) statuses.push((await put(DAY, Array.from({ length: 100 }, (_, i) => ({ key: `own:${page}-${i}`, checked: true })))).status);
  assert.deepEqual(statuses, [200, 200, 200, 400, 400]);

  const empty = new Request('https://aurin.health/app/api/household/invite', { method: 'POST', headers: { Origin: 'https://aurin.health' }, body: 'null' });
  assert.equal((await withLang('en', () => handleHouseholdApi(empty, petr, new URL(empty.url), { signedIn: true }))).status, 400);
});

test('after paused health data nobody is linked until the list is checked again', async () => {
  const core = setupEnv(), petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  const ask = (id, on) => core.sqlite.prepare(`UPDATE dashboard_profile SET profile_json = ${on ? "json_set(profile_json, '$.avoidAsk', json('true'))" : "json_remove(profile_json, '$.avoidAsk')"} WHERE user_id = ?`).run(id);
  const invite = () => api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' });
  ask(10, true);
  const refused = await invite();
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).avoidCheck, true);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_invites').get().n, 0);
  ask(10, false);
  const { token } = await (await invite()).json();
  const accept = () => api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token, name: 'Marie' });
  // The one who joins, then the one who invited and paused since.
  ask(20, true);
  assert.equal((await (await accept()).json()).code, 'check_avoid');
  ask(20, false); ask(10, true);
  const waiting = await accept();
  assert.equal(waiting.status, 409);
  assert.equal((await waiting.json()).avoidCheck, undefined, 'it is not this person who has to check');
  assert.equal(await getUserHouseholdContext(core, 20), null);
  ask(10, false);
  assert.equal((await accept()).status, 200);
});

test('the history of consents keeps each one given for a shared plan and taken back', async () => {
  const core = setupEnv(), petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  core.sqlite.exec(readFileSync(new URL('../migrations/0043_consent_events.sql', import.meta.url), 'utf8'));
  const { token } = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token, name: 'Marie' });
  await api(marie, 'DELETE', '/app/api/household');
  const events = id => core.sqlite.prepare("SELECT action, version FROM consent_events WHERE kind = 'household' AND user_id = ? ORDER BY id").all(id).map(e => ({ ...e }));
  for (const id of [10, 20]) assert.deepEqual(events(id), [{ action: 'given', version: AGREED }, { action: 'withdrawn', version: AGREED }]);
});

test('a pause that could not end the shared plan is finished before health data come back', async () => {
  const { core, petr, marie } = await linked();
  core.sqlite.exec('CREATE TABLE IF NOT EXISTS health_pauses (user_id INTEGER PRIMARY KEY, requested_at TEXT NOT NULL, retry_after TEXT NOT NULL, busy_until TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT)');
  const user = { id: 10, isOwner: false };
  // Ending the plan fails, the deletion does not.
  let down = true;
  const flaky = new Proxy(core, { get: (o, k) => k === 'prepare' ? sql => { if (down && /FROM household_members WHERE user_id/.test(sql)) throw new Error('down'); return o.prepare(sql); } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] });
  const env = { ...petr, RAW_DB: flaky };
  assert.equal((await pauseHealthData(env, user)).pending, true);
  const list = () => core.sqlite.prepare('SELECT diet_avoid_json AS list FROM household_members WHERE user_id = 10').get()?.list;
  assert.equal(list(), '["mushrooms"]');
  // A profile saved meanwhile never empties the list the other person's plan uses.
  await shareSavedDiet(petr, { dietEating: 'everything', dietAvoid: [], avoidAsk: true });
  assert.equal(list(), '["mushrooms"]');
  assert.ok((await resumeHealth(env)).blocked, 'health data stay off while the plan is there');
  down = false;
  assert.equal((await resumeHealth(env)).held, true);
  await resumeDone(env);
  assert.equal(await getUserHouseholdContext(core, 20), null);
  assert.equal(count(core, 'households'), 0);
  assert.equal(await finishHealthPauses(core), null);
  assert.equal((await api(marie, 'GET', '/app/api/household')).status, 200);
});

test('health data paused while an invite is being accepted links nobody', async () => {
  const core = setupEnv(), petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  const { token } = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  core.sqlite.prepare("INSERT INTO user_consents(user_id, kind, version, granted_at, withdrawn_at) VALUES(20, 'health', 'v', 't', 't')").run();
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token, name: 'Marie' })).status, 404);
  assert.equal(count(core, 'households'), 0);
  assert.equal(core.sqlite.prepare("SELECT COUNT(*) AS n FROM user_consents WHERE user_id = 20 AND kind = 'household'").get().n, 0);
  assert.equal(count(core, 'household_invites'), 1, 'the invite of the other person stays');
  // Paused and turned on again meanwhile: the list read before is a deleted one.
  core.sqlite.prepare("UPDATE user_consents SET withdrawn_at = NULL, granted_at = '2999-01-01' WHERE user_id = 20").run();
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token, name: 'Marie' })).status, 404);
  assert.equal(count(core, 'household_members'), 0);
});

test('joining is a consent of its own in the history, also after an own invite', async () => {
  const core = setupEnv(), petr = makeEnv(core, 10), marie = makeEnv(core, 20);
  core.sqlite.exec(readFileSync(new URL('../migrations/0043_consent_events.sql', import.meta.url), 'utf8'));
  await api(marie, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Marie' });
  const { token } = await (await api(petr, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' })).json();
  assert.equal((await api(marie, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token, name: 'Marie' })).status, 200);
  assert.deepEqual(core.sqlite.prepare("SELECT action FROM consent_events WHERE user_id = 20 AND kind = 'household' ORDER BY id").all().map(e => e.action), ['given', 'withdrawn', 'given']);
  // Cancelling an invite that is gone leaves the consent of the one who is linked.
  await api(marie, 'DELETE', '/app/api/household/invite');
  assert.equal(core.sqlite.prepare("SELECT withdrawn_at AS w FROM user_consents WHERE user_id = 20 AND kind = 'household'").get().w, null);
});

test('a pause made while health data are being turned on again keeps its entry, and a stray consent still ends the plan', async () => {
  const { core, petr } = await linked();
  core.sqlite.exec(readFileSync(new URL('../migrations/0032_health_pauses.sql', import.meta.url), 'utf8'));
  const user = { id: 10, isOwner: false }, entries = () => count(core, 'health_pauses');
  const consent = at => core.sqlite.prepare("UPDATE user_consents SET withdrawn_at = ? WHERE user_id = 10 AND kind = 'health'").run(at);
  await pauseHealthData(petr, user);
  await resumeDone(petr);
  assert.equal(entries(), 1, 'still paused');
  // The consent came from a request older than the pause, so nothing ran the pause to its end.
  consent(null);
  core.sqlite.exec("INSERT INTO households(id, created_at) VALUES('left', 't'); INSERT INTO household_members(household_id, user_id, display_name, joined_at) VALUES('left', 10, 'Petr', 't'), ('left', 20, 'Marie', 't')");
  await finishHealthPauses(core, { now: () => new Date(Date.now() + 3600e3) });
  assert.equal(entries(), 0);
  assert.equal(count(core, 'households'), 0);
});

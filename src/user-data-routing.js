// Tables needed before a user's data database is known, or shared by everyone.
// Keep these on the existing DB binding. All remaining PERSONAL_TABLES move
// together, so transactions between health, plans and the diary stay atomic.
export const FOOD_CATALOG_TABLES = new Set([
  'shared_foods', 'shared_recipes', 'food_contributions', 'recipe_contributions', 'food_reports'
]);
export const CENTRAL_PERSONAL_TABLES = new Set([
  'connection_credentials', 'connection_accounts', 'user_consents', 'consent_events', 'user_identities', 'user_passkeys',
  'user_language', 'user_time_zone', 'subscriptions', 'store_originals', 'store_events', 'ai_usage', 'coach_carryover',
  // Apple's refund notification finds a bought pack without the user (coach-packs.js).
  'coach_pack_purchases', 'coach_pack_balance',
  'food_contributions', 'recipe_contributions', 'food_reports', 'support_reports', 'food_suggestions',
  // A phone's push token belongs to one account at a time (push.js).
  'push_tokens',
  // A shared workout is read by whoever has its link (workout-templates.js).
  'workout_shares',
  // The days waiting for the coach's night note, found without opening every user's database (coach-notes.js).
  'coach_note_queue',
  // The last counted day for usage statistics, counted from every request (usage-stats.js).
  'usage_users',
  // Linked household memberships and daily meal portion factors (household.js).
  'household_members', 'household_portions'
]);
const CENTRAL_TABLES = new Set([
  ...CENTRAL_PERSONAL_TABLES, 'users', 'user_invites', 'schema_meta',
  'account_deletions', 'health_pauses', 'user_data_routes', 'user_data_shards', 'ai_limit_memory', 'coach_pack_seen',
  'shared_foods', 'shared_recipes', 'workout_library', 'exercise_techniques',
  'usage_counts', 'usage_retention',
  'auth_challenges', 'email_login_codes', 'review_code_failures', 'request_limits', 'd1_migrations',
  'households', 'household_invites', 'household_meal_plans', 'household_shopping_state'
]);
const TARGET = Symbol('database target');
// "user", "core" or "foods": which database a statement goes to, for the
// slow report (d1-retry.js target).
export const TARGET_KIND = Symbol('database kind');
const STATEMENT = Symbol('database statement');
const routers = new WeakMap();

// The personal tables a user's data database holds; the router and the account move
// (scripts/move-legacy-users.mjs) both take them from here.
export const shardTableNames = personalTables => Object.keys(personalTables).filter(t => !CENTRAL_PERSONAL_TABLES.has(t));

export function routedUserDb(core, personal, personalTables, foods = core) {
  if (core === personal && foods === core) return core;
  if (!routers.has(core)) routers.set(core, new WeakMap());
  const byPersonal = routers.get(core);
  if (!byPersonal.has(personal)) byPersonal.set(personal, new WeakMap());
  const cached = byPersonal.get(personal).get(foods);
  if (cached?.tables === personalTables) return cached.db;
  const local = new Set(shardTableNames(personalTables));
  function target(sql) {
    // Table names inside provider JSON, SQL strings and comments are not tables.
    const code = String(sql).replace(/'(?:''|[^'])*'|--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
    const words = code.match(/[a-z_][a-z_0-9]*/gi)?.map(w => w.toLowerCase()) || [];
    const databases = new Set();
    for (const word of words) {
      if (FOOD_CATALOG_TABLES.has(word)) databases.add(foods);
      else if (local.has(word)) databases.add(personal);
      else if (CENTRAL_TABLES.has(word)) databases.add(core);
    }
    if (databases.size > 1) throw new Error('A query cannot join central and user databases or the food catalogue');
    return databases.values().next().value || core;
  }
  const kindOf = database => database === personal && personal !== core ? 'user' : database === foods && foods !== core ? 'foods' : 'core';
  function wrap(statement, database) {
    return {
      [TARGET]: database, [STATEMENT]: statement, [TARGET_KIND]: kindOf(database),
      bind: (...values) => wrap(statement.bind(...values), database),
      run: (...args) => statement.run(...args),
      first: (...args) => statement.first(...args),
      all: (...args) => statement.all(...args),
      raw: (...args) => statement.raw(...args)
    };
  }
  const db = {
    prepare(sql) { const database = target(sql); return wrap(database.prepare(sql), database); },
    batch(statements) {
      if (!statements.length) return Promise.resolve([]);
      const database = statements[0]?.[TARGET];
      // Validate the entire batch before executing any part. Splitting a D1
      // transaction into two calls would silently lose rollback guarantees.
      if (!database || statements.some(s => s?.[TARGET] !== database)) throw new Error('A batch must belong to one database');
      return database.batch(statements.map(s => s[STATEMENT]));
    },
    exec(sql) { return target(sql).exec(sql); },
    dump() { throw new Error('A routed database cannot be dumped'); }
  };
  byPersonal.get(personal).set(foods, { db, tables: personalTables });
  return db;
}

// Runs in the existing deployment jobs with their Cloudflare credentials.
// Credentials stay in GitHub Actions; they are never stored in a Worker or
// uploaded artifact. Only empty, independently named databases are provisioned.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function parseConfig(text) {
  let output = '', quoted = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (!quoted && c === '/' && next === '/') { while (i < text.length && text[i] !== '\n') i++; output += '\n'; continue; }
    if (!quoted && c === '/' && next === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i++; output += ' '; continue; }
    output += c;
    if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
  }
  return JSON.parse(output);
}

export function shardPlan(config, environment = '') {
  if (environment !== '' && environment !== 'staging') throw new Error('Unsupported environment');
  const selected = environment ? config.env?.[environment] : config;
  const core = selected?.d1_databases?.find(d => d.binding === 'DB');
  const expected = environment ? 'health-data-staging' : 'health-data';
  if (!core || core.database_name !== expected) throw new Error('Unexpected central database');
  const count = Number(selected.vars?.USER_DATA_SHARD_COUNT);
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('Invalid shard count');
  return { core, shards: Array.from({ length: count }, (_, i) => {
    const suffix = String(i + 1).padStart(3, '0');
    return { key: 'data-' + suffix, binding: 'USER_DATA_' + suffix, name: expected + '-users-' + suffix };
  }) };
}

export function runtimeConfig(config, environment, plan, databases) {
  const result = structuredClone(config), selected = environment ? result.env[environment] : result;
  selected.d1_databases = [plan.core, ...plan.shards.map(shard => {
    const db = databases.find(d => d.name === shard.name);
    if (!db?.uuid || db.uuid === plan.core.database_id || db.jurisdiction !== 'eu') throw new Error('Invalid shard database');
    return { binding: shard.binding, database_name: shard.name, database_id: db.uuid, migrations_dir: 'migrations' };
  })];
  if (new Set(selected.d1_databases.map(d => d.database_id)).size !== selected.d1_databases.length) throw new Error('Duplicate database binding');
  selected.vars.USER_DATA_ROUTING = 'true';
  return result;
}

// A database new to the directory: kept in reserve (no accounts) when another
// already takes accounts, so the server opens it only when the free places run
// low (tenancy.js openReserveShards); the first one of a new environment opens
// at once. 25 accounts each. Later deploys keep what is there (capacity,
// closed or opened databases, user assignments).
export function registrySql(shard) {
  return `INSERT INTO user_data_shards(shard_key,binding_name,state,accepting_new,reserve,max_users,max_bytes) SELECT '${shard.key}','${shard.binding}','ready',open,1-open,25,7000000000 FROM (SELECT CASE WHEN EXISTS(SELECT 1 FROM user_data_shards WHERE shard_key!='legacy' AND state='ready' AND accepting_new=1) THEN 0 ELSE 1 END AS open) WHERE 1 ON CONFLICT(shard_key) DO NOTHING;`;
}

export const ACTIVATION_SQL = `
INSERT INTO user_data_routes(user_id,shard_key)
  SELECT id,'legacy' FROM users
  WHERE (SELECT value FROM schema_meta WHERE key='user_data_sharding_enabled')='0'
  ON CONFLICT(user_id) DO NOTHING;
UPDATE schema_meta SET value='1',updated_at=CURRENT_TIMESTAMP
  WHERE key='user_data_sharding_enabled' AND value='0';
`;

export async function provisionDatabases({ accountId, token, plan, fetchImpl = fetch }) {
  if (!/^[a-f0-9]{32}$/i.test(accountId || '') || !token) throw new Error('Cloudflare credentials are missing');
  async function request(path, options = {}) {
    const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database${path}`, {
      ...options, signal: AbortSignal.timeout(30000), headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error('Cloudflare D1 request failed: HTTP ' + response.status);
    return data;
  }
  const all = [];
  for (let page = 1; ; page++) {
    const data = await request('?per_page=100&page=' + page);
    all.push(...data.result);
    if (page >= (data.result_info?.total_pages || 1)) break;
    if (page >= 100) throw new Error('Too many database pages');
  }
  // The test server has a Cloudflare account of its own, so its token cannot
  // reach the live data. If the live databases show up here, the staging
  // environment still holds the live account's token or ID.
  if (plan.core.database_name === 'health-data-staging' && all.some(d => d.name === 'health-data' || d.name?.startsWith('health-data-users-') || d.name === 'petrfitness-foods')) {
    throw new Error('The test server token sees the live databases; give the GitHub environment staging the test account token and ID');
  }
  const databases = [];
  const core = all.find(d => d.uuid === plan.core.database_id);
  if (!core || core.name !== plan.core.database_name) throw new Error('Central database identity mismatch');
  const plannedNames = new Set(plan.shards.map(s => s.name));
  if (all.some(d => d.name?.startsWith(plan.core.database_name + '-users-') && !plannedNames.has(d.name))) {
    throw new Error('Refusing to remove existing user database bindings; increase or preserve shard count');
  }
  // A user database that is gone but still has accounts was deleted by mistake. An empty one
  // under its name would go live and look like everyone's data was lost.
  if (plan.shards.some(shard => !all.some(d => d.name === shard.name))) {
    const sql = async query => (await request('/' + core.uuid + '/query', { method: 'POST', body: JSON.stringify({ sql: query }) })).result?.[0]?.results || [];
    const known = await sql("SELECT name FROM sqlite_master WHERE type='table' AND name='user_data_routes'");
    const used = known.length ? await sql('SELECT DISTINCT shard_key FROM user_data_routes') : [];
    const lost = plan.shards.filter(shard => !all.some(d => d.name === shard.name) && used.some(row => row.shard_key === shard.key));
    if (lost.length) throw new Error(`A user database with accounts is missing: ${lost.map(shard => shard.name).join(', ')}. Restore it first (undelete within 7 days, or from the backup)`);
  }
  for (const shard of plan.shards) {
    let db = all.find(d => d.name === shard.name);
    if (db) db = (await request('/' + db.uuid)).result;
    else db = (await request('', { method: 'POST', body: JSON.stringify({ name: shard.name, jurisdiction: 'eu' }) })).result;
    if (db.name !== shard.name || !db.uuid || db.uuid === plan.core.database_id || db.jurisdiction !== 'eu') throw new Error('Unexpected existing shard');
    databases.push(db);
  }
  return databases;
}

async function main() {
  const environment = process.argv.includes('--staging') ? 'staging' : '';
  const activate = process.argv.includes('--activate');
  const afterDeploy = process.argv.includes('--after-deploy');
  const config = parseConfig(readFileSync('wrangler.jsonc', 'utf8'));
  const plan = shardPlan(config, environment);
  const configPath = 'wrangler.runtime.jsonc';
  mkdirSync('.wrangler/user-shards', { recursive: true });
  const envArgs = environment ? ['--env', environment] : [];
  function wrangler(args) {
    // Remote schema/migration output is never echoed: a later data migration
    // could quote rows. Show only the operation and database name ourselves.
    try { return execFileSync('npx', ['--yes', 'wrangler@4.147.0', ...args, '--config', configPath, ...envArgs], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }); }
    catch (error) { throw new Error('Shard deployment command failed, exit ' + error.status); }
  }
  // SQL goes as --command, not --file: wrangler sends --file through D1's import, which
  // takes the database offline ("long-running import") and ran on all 31 databases at
  // every deploy while users synced (2026-11-12). These files are small and idempotent.
  // One --command=… argument: a file starting with a "-- comment" would otherwise be read as options.
  function executeSql(database, file) {
    return wrangler(['d1', 'execute', database, '--remote', '--command=' + readFileSync(file, 'utf8')]);
  }
  if (activate) {
    const file = '.wrangler/user-shards/activate.sql';
    writeFileSync(file, ACTIVATION_SQL);
    executeSql(plan.core.database_name, file);
    console.log('User data routing activated; existing histories remain on legacy DB.');
    return;
  }
  // after-deploy/*.sql on every database, once the new Worker is live: data changes the
  // previous version could still undo while the deploy ran. Each file guards itself.
  if (afterDeploy) {
    const files = readdirSync('after-deploy').filter(f => f.endsWith('.sql')).sort();
    for (const name of [plan.core.database_name, ...plan.shards.map(s => s.name)]) {
      for (const file of files) executeSql(name, 'after-deploy/' + file);
      console.log('After-deploy changes applied to ' + name);
    }
    return;
  }
  const databases = await provisionDatabases({ accountId: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_API_TOKEN, plan });
  writeFileSync(configPath, JSON.stringify(runtimeConfig(config, environment, plan, databases), null, 2) + '\n');
  const registry = [];
  for (const shard of plan.shards) {
    console.log('Preparing user database ' + shard.name);
    executeSql(shard.name, 'staging/schema.sql');
    wrangler(['d1', 'migrations', 'apply', shard.name, '--remote']);
    executeSql(shard.name, 'staging/user-data-shard.sql');
    // On later deploys preserve operator capacity/drain settings. Re-registering
    // does not reopen a full database or change existing user assignments.
    registry.push(registrySql(shard));
  }
  const file = '.wrangler/user-shards/register.sql';
  writeFileSync(file, registry.join('\n') + '\n');
  executeSql(plan.core.database_name, file);
  console.log('Prepared ' + plan.shards.length + ' user databases; no personal history was copied.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

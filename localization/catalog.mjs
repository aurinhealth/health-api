import { parse } from 'acorn';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
export const languages = ['de', 'fr', 'es'];
const key = (cs, en) => JSON.stringify([cs, en]);

// A sentence with its expressions as {0}, {1}. Keep them opaque: never evaluate them or expose their source.
// Words chosen inside it (easy ? 'an easy ride' : 'a hard ride') give one sentence each; an ending ('s' or '') stays a slot.
function phrases(node) {
  const SLOT = '\0', word = t => /[A-Za-z]{2}/.test(t.replaceAll(SLOT, ''));
  const join = (a, b) => a.flatMap(x => b.map(y => x + y));
  const texts = (function options(n) {
    if (n?.type === 'Literal' && typeof n.value === 'string') return [n.value];
    if (n?.type === 'TemplateLiteral') return n.quasis.reduce((all, q, i) => join(i ? join(all, options(n.expressions[i - 1])) : all, [q.value.cooked]), ['']);
    if (n?.type === 'BinaryExpression' && n.operator === '+') return join(options(n.left), options(n.right));
    // easy ? 'an easy ride' : 'a hard ride', or { ride: 'an easy ride', run: 'an easy run' }[sport] || 'an easy session'
    const choices = n?.type === 'ConditionalExpression' ? [n.consequent, n.alternate] : n?.type === 'LogicalExpression' ? [n.left, n.right]
      : n?.type === 'MemberExpression' && n.object.type === 'ObjectExpression' ? n.object.properties.map(p => p.value) : null;
    if (choices) {
      const all = [...new Set(choices.flatMap(options))];
      if (all.some(word)) return all;
    }
    return [SLOT];
  })(node);
  return texts.map(text => { let next = 0; return text.replaceAll(SLOT, () => '{' + next++ + '}'); });
}

// L under another name: a parameter, or the t of reviewText().
const ALIASES = { 'fuel-day.js': ['L'], 'ride-review.js': ['t', 'tr'], 'run-review.js': ['t'], 'assistant-chats.js': ['feedbackError'] };

// Only extract literal pairs. Never evaluate code or export private prompts.
export function scanServer(code, file, add, manual, templates = new Map()) {
  const tree = parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const names = new Set(tree.body.filter(n => n.type === 'ImportDeclaration' && n.source.value.endsWith('/lang.js'))
    .flatMap(n => n.specifiers.filter(s => s.imported?.name === 'L').map(s => s.local.name)));
  for (const name of ALIASES[file.split('/').at(-1)] || []) names.add(name);
  function visit(node) {
    if (!node?.type) return;
    if (node.type === 'CallExpression' && names.has(node.callee.name)) {
      const pair = node.arguments.map(a => a.type === 'Literal' ? a.value :
        a.type === 'TemplateLiteral' && !a.expressions.length ? a.quasis[0].value.cooked : null);
      const ref = file + ':' + node.loc.start.line;
      if (pair.length === 2 && pair.every(s => typeof s === 'string')) add(...pair, ref);
      else {
        manual.push(ref);
        for (const text of phrases(node.arguments[1])) {
          if (!/[A-Za-z]/.test(text.replace(/\{\d+\}/g, ''))) continue;
          if (!templates.has(text)) templates.set(text, { text, refs: [] });
          templates.get(text).refs.push(ref);
        }
      }
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child?.type) visit(child);
    }
  }
  if (names.size) visit(tree);
}

// Texts kept in data tables and shown through L(row.cs, row.en): the tables with a Czech and an
// English column, and where the first pair starts. Constants named *_EN and objects with cs/en
// fields are found by themselves.
const TABLES = {
  'account-sync.js': { GOOGLE_PARTS: 0 },
  'activity-type.js': { ACTIVITY_TYPES: 1, AURIN_TYPES: 1 },
  'athlete-focus.js': { KIND_LABEL: 0 },
  'coach-data-answers.js': { RANGE_WORDS: 0, WHY: 0, STATE: 0, SPORT_WORDS: 0, WEEKDAYS: 0 },
  'coach-gap-checkin.js': { EASY: 0 },
  'coach-settings-cards.js': { SETTINGS: 0, THRESHOLD: 0 },
  'coach-setup-cards.js': { NOTIFY_KINDS: 0, PLACE: 0 },
  'coach-sleep-type-cards.js': { LOAD: 0 },
  'gym-equipment.js': { STATION_PICKER: 1, STATION_USE: 0 },
  'gym-review.js': { MUSCLES: 0 },
  'journal-catalog.js': { CATEGORY_TEXT: 0, CATALOG: 1, MOOD_WORDS: 0, MOOD_LABELS: 1, PART_TEXT: 0 },
  'app-food.js': { MEALS: 1 },
  'micronutrients.js': { FOODS_FOR: 0 },
  'recovery-plan.js': { AREA_NAMES: 0 },
  'recovery-today.js': { AREAS: 0 },
  'shopping.js': { TITLES: 0 },
  'stretching.js': { CARDIO_MACHINES: 1 },
  'watch-forward.js': { NAME: 0 }
};
// Never shown through L: the website, sign-in pages and e-mails, the coach's test scenarios, workout names and the food catalogue.
const NO_TABLES = ['site-pages.js', 'site-overview-copy.js', 'site-home-copy.js', 'google-login.js', 'native-connect.js', 'email-sender.js', 'product-emails.js',
  'coach-eval.js', 'swimming-workouts.js', 'staples-data.js'];

export function scanTables(code, name, add) {
  if (NO_TABLES.includes(name)) return;
  const text = n => n?.type === 'Literal' && typeof n.value === 'string' ? n.value : null;
  // days => 'The last ' + days + ' days' is a sentence too.
  const take = n => {
    if (n?.type === 'ArrowFunctionExpression') n = n.body;
    if (n) for (const value of phrases(n)) if (/[A-Za-z]{2}/.test(value.replace(/\{\d+\}/g, ''))) add(value, 'src/' + name + ':' + n.loc.start.line);
  };
  // Every string of a value, without the keys.
  const all = n => {
    if (n?.type === 'ObjectExpression') n.properties.forEach(p => all(p.value));
    else if (n?.type === 'ArrayExpression') n.elements.forEach(all);
    else take(n);
  };
  const column = (n, first) => {
    const row = n?.type === 'ArrayExpression' ? n.elements : n?.type === 'CallExpression' && n.callee.type === 'Identifier' ? n.arguments : null;
    if (row && text(row[first]) != null && text(row[first + 1]) != null) for (let i = first + 1; i < row.length && text(row[i]) != null && text(row[i - 1]) != null; i += 2) { take(row[i]); if (first) break; }
    else for (const child of Object.values(n)) (Array.isArray(child) ? child : [child]).forEach(c => c?.type && column(c, first));
  };
  (function visit(n) {
    if (!n?.type) return;
    if (n.type === 'VariableDeclarator' && n.init) {
      if (/(^|_)EN$/.test(n.id.name)) return all(n.init);
      const first = TABLES[name]?.[n.id.name];
      if (first != null) column(n.init, first);
    }
    // plural(n, 'den', 'dny', 'dní', 'day', 'days')
    if (n.type === 'CallExpression' && n.callee.name === 'plural') n.arguments.slice(4).forEach(take);
    // bilingual({ a: 'česky' }, { a: 'in English' })
    if (n.type === 'CallExpression' && n.callee.name === 'bilingual') all(n.arguments[1]);
    if (n.type === 'ObjectExpression') {
      const keys = n.properties.map(p => p.key?.name ?? p.key?.value);
      n.properties.forEach((p, i) => {
        // label: ['kolena', 'knee']
        if (keys[i] === 'label' && p.value.type === 'ArrayExpression' && p.value.elements.length === 2) take(p.value.elements[1]);
        if ((keys[i] === 'en' && (keys.includes('cs') || keys.includes('label'))) || (/En$/.test(keys[i]) && keys.includes(keys[i].replace(/En$/, 'Cs')))) all(p.value);
      });
    }
    for (const child of Object.values(n)) (Array.isArray(child) ? child : [child]).forEach(visit);
  })(parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true }));
}

export function sources() {
  const templates = new Map();
  const entries = new Map(), manual = [], ios = new Map(), conflicts = new Set();
  function add(cs, en, ref) {
    const id = key(cs, en);
    if (!entries.has(id)) entries.set(id, { cs, en, refs: [] });
    entries.get(id).refs.push(ref);
  }
  const file = 'ios-native/Shared/en.lproj/Localizable.strings';
  const lines = read('../' + file).replace(/\/\*[\s\S]*?\*\//g, s => s.replace(/[^\n]/g, '')).split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const match = line.match(/^\s*("(?:[^"\\]|\\.)*")\s*=\s*("(?:[^"\\]|\\.)*");\s*$/);
    if (!match) throw Error('Unsupported strings syntax at ' + file + ':' + (i + 1));
    const [cs, en] = match.slice(1).map(s => JSON.parse(s));
    if (ios.has(cs) && ios.get(cs) !== en) conflicts.add(cs);
    ios.set(cs, en);
    add(cs, en, file + ':' + (i + 1));
  });
  for (const name of readdirSync(new URL('../src/', import.meta.url)).sort()) {
    if (!name.endsWith('.js')) continue;
    const code = read('../src/' + name);
    scanServer(code, 'src/' + name, add, manual, templates);
    scanTables(code, name, (text, ref) => {
      if (!templates.has(text)) templates.set(text, { text, refs: [] });
      templates.get(text).refs.push(ref);
    });
  }
  return { entries, manual, conflicts, templates: [...templates.values()] };
}

// Compare argument positions and types, including repeated arguments and literal percent signs.
function formats(text) {
  let index = 0;
  // Aurin uses a space after a plain percent in prose ("85% of"), never as a printf flag.
  return [...text.matchAll(/%%|%(?:(\d+)\$)?[-+#0]*\d*(?:\.\d+)?((?:ll|hh|[hlzjtL])?[diuoxXfFeEgGaAcsp@])|%/g)]
    .map(([raw, pos, type]) => type ? (pos || ++index) + ':' + type : raw).sort().join(',');
}

// Pass a stale array to collect outdated pairs instead of failing: main and a release branch share one catalog.
export function catalog(source = sources(), translations = JSON.parse(read('translations.json')), stale) {
  const seen = new Set();
  const rows = new Map([...source.entries].map(([id, row]) => [id, { ...row }]));
  for (const { cs, en, ...values } of translations) {
    const id = key(cs, en);
    if (seen.has(id)) throw Error('Duplicate translation ' + id);
    seen.add(id);
    if (!rows.has(id)) {
      if (!stale) throw Error('Source changed or removed ' + id);
      stale.push(id);
      continue;
    }
    for (const [lang, text] of Object.entries(values)) {
      const sourceDraft = lang === 'csDraft' || lang === 'enDraft';
      const original = lang === 'csDraft' ? cs : en;
      if ((!sourceDraft && !languages.includes(lang)) || typeof text !== 'string' || !text.trim() || formats(text) !== formats(original))
        throw Error('Invalid translation or placeholders for ' + lang + ' ' + id);
      rows.get(id)[lang] = text;
    }
  }
  return [...rows.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = sources(), stale = [], rows = catalog(source, undefined, stale);
  const [mode = 'status', lang] = process.argv.slice(2);
  if (mode === 'status') {
    console.log(rows.length, 'unique static pairs,', source.manual.length, 'dynamic server calls');
    console.log(rows.filter(r => r.csDraft || r.enDraft).length, 'pairs with suggested source edits');
    console.log('Outdated pairs, not used:', stale);
    console.log('Conflicting iOS keys:', [...source.conflicts]);
    for (const l of languages) console.log(l, rows.filter(r => r[l]).length, 'manual,', rows.filter(r => !r[l]).length, 'outside manual glossary');
  } else if (mode === 'export') {
    console.log(JSON.stringify({ rows, manual: source.manual, conflicts: [...source.conflicts], templates: source.templates }, null, 2));
  } else if (mode === 'missing' && languages.includes(lang)) {
    console.log(JSON.stringify(rows.filter(r => !r[lang]), null, 2));
  } else throw Error('Expected status, export or missing <' + languages.join('|') + '>');
}

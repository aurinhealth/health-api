import { parse } from 'acorn';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
export const languages = ['de', 'fr', 'es'];
const key = (cs, en) => JSON.stringify([cs, en]);

// Only extract literal pairs. Never evaluate code or export private prompts.
export function scanServer(code, file, add, manual, templates = new Map()) {
  const tree = parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const names = new Set(tree.body.filter(n => n.type === 'ImportDeclaration' && n.source.value.endsWith('/lang.js'))
    .flatMap(n => n.specifiers.filter(s => s.imported?.name === 'L').map(s => s.local.name)));
  function visit(node) {
    if (!node?.type) return;
    if (node.type === 'CallExpression' && names.has(node.callee.name)) {
      const pair = node.arguments.map(a => a.type === 'Literal' ? a.value :
        a.type === 'TemplateLiteral' && !a.expressions.length ? a.quasis[0].value.cooked : null);
      const ref = file + ':' + node.loc.start.line;
      if (pair.length === 2 && pair.every(s => typeof s === 'string')) add(...pair, ref);
      else {
        manual.push(ref);
        // Keep expressions opaque. Never evaluate them or expose their source.
        let next = 0;
        const slot = () => '{' + next++ + '}';
        function phrase(n) {
          if (n?.type === 'Literal' && typeof n.value === 'string') return n.value;
          if (n?.type === 'TemplateLiteral') return n.quasis.map((q, i) => (i ? slot() : '') + q.value.cooked).join('');
          if (n?.type === 'BinaryExpression' && n.operator === '+') return phrase(n.left) + phrase(n.right);
          return slot();
        }
        const text = phrase(node.arguments[1]);
        if (/[A-Za-z]/.test(text)) {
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
    if (name.endsWith('.js')) scanServer(read('../src/' + name), 'src/' + name, add, manual, templates);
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

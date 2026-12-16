"""Rebuild iOS and Worker preview files in an isolated output directory."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from offline import extras, TOKEN
from pack import pack

def entries(inventory, lang):
    for i, row in enumerate(inventory['rows']):
        yield i, row.get('enDraft', row['en']), row.get(lang)
    for key, value in extras():
        yield key, value, None
    for template in inventory['templates']:
        yield ['template', *template['refs']], template['text'], None

def identity(index, text, inventory):
    if isinstance(index, int):
        row = inventory['rows'][index]
        context = [row['cs'], row['en']]
    else:
        context = index[:1] if index[0] == 'template' else index
    return hashlib.sha256(json.dumps([context,text], ensure_ascii=False).encode()).hexdigest()[:20]

def build(root, inventory, lang):
    records = json.loads(Path(f'localization/drafts/{lang}.json').read_text(encoding='utf8'))
    missing = 0
    with (root / f'{lang}.jsonl').open('w', encoding='utf8') as out:
        for index, text, approved in entries(inventory, lang):
            if not text.strip():
                continue
            key = identity(index, text, inventory)
            if approved is not None:
                value, state = approved, 'existing'
            elif key in records:
                value, state = records[key]
            else:
                value, state = text, 'blocked'
                missing += 1
            if TOKEN.findall(value) != TOKEN.findall(text) or not value.strip():
                state = 'blocked'
            out.write(json.dumps([index, text, value, state], ensure_ascii=False) + '\n')
    print(lang, 'missing or stale', missing)
    pack(lang, root)

if __name__ == '__main__':
    root = Path(sys.argv[1])
    root.mkdir(exist_ok=False, parents=True)
    data = subprocess.check_output(['node', 'localization/catalog.mjs', 'export'])
    (root / 'inventory.json').write_bytes(data)
    for code in ('de','fr','es'):
        build(root, json.loads(data), code)
    shutil.copyfile('localization/server-preview.mjs', root / 'preview/src/language-preview.js')

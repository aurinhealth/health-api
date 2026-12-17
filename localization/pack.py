"""Build an isolated preview overlay. Never write into a release checkout."""
import json
import plistlib
from pathlib import Path
from offline import TOKEN, extras

def pack(lang, root):
    if lang not in ('de', 'fr', 'es'):
        raise ValueError(lang)
    source = json.loads((root / 'inventory.json').read_text())
    rows = source['rows']
    tables = {}
    server = []
    review = []
    supplemental = {tuple(key): value for key, value in extras()}
    for line in (root / f'{lang}.jsonl').read_text().splitlines():
        index, original, draft, status = json.loads(line)
        if isinstance(index, list) and index[0] == 'template':
            review.append([index, original, draft, 'template'])
            continue
        if isinstance(index, int):
            row = rows[index]
            expected = row.get('enDraft', row['en'])
        else:
            expected = supplemental[tuple(index)]
        if expected != original:
            raise ValueError(f'Stale draft: {index}')
        blocked = status == 'blocked' or not draft.strip() or TOKEN.findall(original) != TOKEN.findall(draft)
        if blocked or status in ('unchanged', 'check-context'):
            review.append([index, original, draft, 'blocked' if blocked else status])
        value = original if blocked else draft
        if isinstance(index, int):
            if any(ref.startswith('src/') for ref in row['refs']) and not blocked and original != draft:
                server.append([row['cs'], row['en'], value])
            if not any(ref.startswith('ios-native/') for ref in row['refs']):
                continue
            if row['cs'] in source['conflicts'] and row['en'] != 'From your photo':
                continue
            path = 'ios-native/Shared/en.lproj/Localizable.strings'
            key = row['cs']
        else:
            path, key, *fields = index
        if path.endswith('.stringsdict'):
            if path not in tables:
                tables[path] = plistlib.loads(Path(path).read_bytes())
            part = tables[path][key]
            for field in fields[:-1]:
                part = part[field]
            part[fields[-1]] = value
        else:
            tables.setdefault(path, {})[key] = value
    overlay = root / 'preview'
    for path, data in tables.items():
        dest = overlay / path.replace('/en.lproj/', f'/{lang}.lproj/')
        dest.parent.mkdir(parents=True, exist_ok=True)
        if path.endswith('.stringsdict'):
            dest.write_bytes(plistlib.dumps(data, sort_keys=False))
        else:
            quote = lambda s: json.dumps(s, ensure_ascii=False)
            dest.write_text(''.join(f'{quote(k)} = {quote(v)};\n' for k,v in data.items()))
    # JSON inside an ES module, never execute template text.
    worker = overlay / 'src' / f'preview-{lang}.js'
    worker.parent.mkdir(parents=True, exist_ok=True)
    worker.write_text('export default ' + json.dumps(server, ensure_ascii=False) + ';\n')
    (root / f'review-{lang}.json').write_text(json.dumps(review, ensure_ascii=False, indent=2))
    print(lang, 'iOS keys', len(tables['ios-native/Shared/en.lproj/Localizable.strings']), 'server pairs', len(server), 'review', len(review))

if __name__ == '__main__':
    import sys
    pack(sys.argv[1], Path('drafts'))

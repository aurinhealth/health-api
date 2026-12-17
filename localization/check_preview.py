"""Integration checks for a generated overlay. Run from repository root."""
import json
from pathlib import Path
import plistlib
import sys
from offline import TOKEN

root = Path(sys.argv[1])
assert TOKEN.findall('Log ${drink} in ${applicationName}') == ['${drink}', '${applicationName}']
assert TOKEN.findall('Aurin: ${metric}') == ['Aurin', '${metric}']
for lang, today in [('de','Heute'), ('fr','Aujourd’hui'), ('es','Hoy')]:
    entries = [json.loads(line) for line in (root / f'{lang}.jsonl').read_text().splitlines()]
    assert entries
    for index, text, value, status in entries:
        assert status != 'blocked' and value.strip(), (lang,index)
        assert TOKEN.findall(text) == TOKEN.findall(value), (lang,index)
    ios = root / 'preview/ios-native'
    shared = ios / 'Shared' / f'{lang}.lproj'
    assert f'"Dnes" = "{today}";' in (shared / 'Localizable.strings').read_text()
    assert plistlib.loads((shared / 'Plurals.stringsdict').read_bytes())
    for directory in [shared, ios / 'AurinWatch' / f'{lang}.lproj']:
        assert 'NSHealthShareUsageDescription' in (directory / 'InfoPlist.strings').read_text()
    module = (root / 'preview/src' / f'preview-{lang}.js').read_text()
    rows = json.loads(module.removeprefix('export default ').removesuffix(';\n'))
    assert rows and len(rows) == len({(cs,en) for cs,en,value in rows})
    print(lang, len(entries), 'entries verified')

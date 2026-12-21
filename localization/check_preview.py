"""Integration checks for a generated overlay. Run from repository root."""
import json
from pathlib import Path
import plistlib
import sys
from offline import TOKEN, same_tokens

root = Path(sys.argv[1])
assert TOKEN.findall('Log ${drink} in ${applicationName}') == ['${drink}', '${applicationName}']
assert TOKEN.findall('Aurin: ${metric}') == ['Aurin', '${metric}']
assert same_tokens('%1$@ of %2$@', '%2$@ von %1$@', 'de') and not same_tokens('%@ of %d', '%d von %@', 'de')
assert same_tokens('1,990 CZK 2.5 km', '1 990 CZK 2,5 km', 'fr') and same_tokens('1,990 CZK', '1.990 CZK', 'de')
assert not same_tokens('5 km', '6 km', 'es') and not same_tokens('Z2', 'Z5', 'de') and not same_tokens('1.005 km', '1005 km', 'de')
assert not same_tokens('a few brisk 25s', 'quelques longueurs rapides', 'fr')
assert same_tokens('after 2 pm', 'nach 14 Uhr', 'de') and not same_tokens('after 2 pm', 'nach 15 Uhr', 'de')
for lang, today in [('de','Heute'), ('fr','Aujourd’hui'), ('es','Hoy')]:
    entries = [json.loads(line) for line in (root / f'{lang}.jsonl').read_text().splitlines()]
    assert entries
    for index, text, value, status in entries:
        assert status != 'blocked' and value.strip(), (lang,index)
        assert same_tokens(text, value, lang), (lang,index)
    ios = root / 'preview/ios-native'
    shared = ios / 'Shared' / f'{lang}.lproj'
    assert f'"Dnes" = "{today}";' in (shared / 'Localizable.strings').read_text()
    assert plistlib.loads((shared / 'Plurals.stringsdict').read_bytes())
    for directory in [shared, ios / 'AurinWatch' / f'{lang}.lproj']:
        assert 'NSHealthShareUsageDescription' in (directory / 'InfoPlist.strings').read_text()
    module = (root / 'preview/src/languages' / f'{lang}.js').read_text()
    pack = json.loads(module.split('export default ', 1)[1].removesuffix(';\n'))
    rows = pack['texts']
    assert rows and pack['templates'] and len(rows) == len({(cs,en) for cs,en,value in rows})
    print(lang, len(entries), 'entries verified')

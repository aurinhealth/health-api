"""Produce review files only. No user data, network translation or API keys."""
import json
import plistlib
import re
import sys
from pathlib import Path

# Keep literals out of the model, including format arguments and product names.
TOKEN = re.compile(r'https?://[^\s)]+|\$\{\w+\}|%#@\w+@|%%|%(?:\d+\$)?[-+#0]*\d*(?:\.\d+)?(?:ll|hh|[hlzjtL])?[diuoxXfFeEgGaAcsp@]|%|\{\d+\}|\n|(?<!\w)(?:Aurin Pro|Aurin|App Store|OpenAI|Apple Health|Apple Watch|HealthKit|Google Health|Intervals\.icu|Strava|Garmin|Wahoo|VO2max|VO₂max|FTP|HRV|RPE|RIR|CTL|TSS|TSB|CSS|BMI|BMR|kcal|bpm|rpm|kg|km|ml|mg|(?<![.])g|(?<![’\x27])m(?![’\x27])|W|[0-9]+(?:[.,:][0-9]+)*)(?!\w)')
WORDS = re.compile('[a-zA-Z]')

# Plain printf arguments are filled in order, numbered ones and {n} may move.
PLAIN = re.compile(r'%(?![0-9]+\$)[-+#0]*\d*(?:\.\d+)?(?:ll|hh|[hlzjtL])?[diuoxXfFeEgGaAcsp@]')

THOUSANDS = {'en': ',', 'de': '.\u202f\u00a0 ', 'es': '.\u202f\u00a0 ', 'fr': '\u202f\u00a0 '}

def tokens(text, lang='en'):
    # Read separators the way the language writes them: 1,990.5 in English is
    # 1.990,5 in German and Spanish and 1 990,5 in French.
    text = re.sub(f'(?<=\\d)[{THOUSANDS[lang]}](?=\\d{{3}}(?!\\d))', '', text)
    if lang != 'en':
        text = re.sub(r'(?<=\d),(?=\d)', '.', text)
    found = TOKEN.findall(text)
    words = [t for t in found if not re.fullmatch(r'[0-9.,:]+', t)]
    # Every number counts, also inside words (Z2, 25s), outside the placeholders.
    bare = TOKEN.sub(lambda m: ' ' if m.group().startswith(('%', '{', '$', 'http')) else m.group(), text)
    return sorted(words) + sorted(re.findall(r'\d+(?:[.:]\d+)*', bare))

def same_tokens(text, value, lang='en'):
    # "after 2 pm" is "nach 14 Uhr" where the clock runs to 24.
    if lang != 'en' and not re.search(r'\bpm\b', value):
        text = re.sub(r'\b(\d{1,2}) pm\b', lambda m: f'{int(m[1]) % 12 + 12} pm', text)
    return tokens(text) == tokens(value, lang) and PLAIN.findall(text) == PLAIN.findall(value)

REVISIONS = {
    'es': '5bc4493d463cf000c1f0b50f8d56886a392ed4ab',
    'fr': 'dd7f6540a7a48a7f4db59e5c0b9c42c8eea67f18',
    'de': '6183067f769a302e3861815543b9f312c71b0ca4',
}

def whole(text):
    # Keep words together around variables. Reject any missing or reordered slot.
    markers = {}
    def protect(m):
        token = m.group()
        if token.startswith(('%', '{', '$', 'http')) or token == '\n':
            marker = str(913000 + len(markers))
            markers[marker] = token
            return marker
        return token
    return TOKEN.sub(protect, text).strip(), markers

def sentence(text, translations):
    phrase, markers = whole(text)
    if phrase not in translations:
        return None
    value = translations[phrase]
    if re.findall(r'913\d{3}', value) != list(markers):
        return None
    for marker, token in markers.items():
        value = value.replace(marker, token)
    if TOKEN.findall(value) != TOKEN.findall(text) or not value.strip():
        return None
    return text[:len(text)-len(text.lstrip())] + value + text[len(text.rstrip()):]

def fields(text):
    end = 0
    for m in TOKEN.finditer(text):
        yield text[end:m.start()], False
        yield m.group(), True
        end = m.end()
    yield text[end:], False

def translate_pieces(text, translations):
    def part(s):
        core = s.strip()
        if core not in translations:
            return s
        return s[:len(s)-len(s.lstrip())] + translations[core] + s[len(s.rstrip()):]
    return ''.join(s if fixed else part(s) for s, fixed in fields(text))

def model_translate(lang, words):
    import ctranslate2
    import sentencepiece
    from ctranslate2.converters import TransformersConverter
    from huggingface_hub import snapshot_download
    if lang not in ('de', 'fr', 'es'):
        raise ValueError(lang)
    model = f'Helsinki-NLP/opus-mt-en-{lang}'
    root = Path(snapshot_download(model, revision=REVISIONS[lang], allow_patterns=['*.json', '*.spm', 'pytorch_model.bin'], max_workers=2))
    print('OPUS-MT', model, root.name)
    TransformersConverter(str(root)).convert('weights', quantization='int8')
    sp = sentencepiece.SentencePieceProcessor(model_file=str(root / 'source.spm'))
    target = sentencepiece.SentencePieceProcessor(model_file=str(root / 'target.spm'))
    translator = ctranslate2.Translator('weights', device='cpu', compute_type='int8', intra_threads=3)
    tokens = [t + ["</s>"] for t in sp.encode(words, out_type=str)]
    results = translator.translate_batch(tokens, beam_size=2, max_batch_size=640,
                                         batch_type='tokens', max_decoding_length=320,
                                         max_input_length=0, repetition_penalty=1.1)
    return dict(zip(words, (target.decode(r.hypotheses[0]).strip() for r in results), strict=True))

def extras():
    for path in sorted(Path('ios-native').glob('*/en.lproj/*strings*')):
        if path.name == 'Localizable.strings':
            continue
        if path.suffix == '.stringsdict':
            for key, entry in plistlib.loads(path.read_bytes()).items():
                for field, value in entry.items():
                    if isinstance(value, str):
                        yield [str(path), key, field], value
                    else:
                        for form, phrase in value.items():
                            if not form.startswith('NSString'):
                                yield [str(path), key, field, form], phrase
        else:
            for line in path.read_text().splitlines():
                if line.strip().startswith('"'):
                    key, value = json.loads('[' + re.sub(r'"\s*=\s*"', '","', line.strip().removesuffix(';'), count=1) + ']')
                    yield [str(path), key], value

def generate(lang, inventory, translate=model_translate):
    entries = [(i, row.get('enDraft', row['en']), row.get(lang))
               for i, row in enumerate(inventory['rows'])]
    entries.extend((key, value, None) for key, value in extras())
    entries.extend((['template', *row['refs']], row['text'], None) for row in inventory.get('templates', []))
    pieces = {s.strip() for _, text, known in entries if not known
              for s, fixed in fields(text) if not fixed and WORDS.search(s)}
    full = {whole(text)[0] for _, text, known in entries if not known and TOKEN.search(text)
            and WORDS.search(whole(text)[0]) and len(text) < 600}
    phrases = sorted(pieces | full, key=lambda s: (len(s), s))
    translated = translate(lang, phrases)
    out = Path('drafts')
    out.mkdir(exist_ok=True)
    stats = {}
    with (out / f'{lang}.jsonl').open('w', encoding='utf8') as file:
        for index, text, known in entries:
            value = known or sentence(text, translated) or translate_pieces(text, translated)
            status = 'existing' if known else 'draft'
            if not known:
                if TOKEN.findall(value) != TOKEN.findall(text) or (text.strip() and not value.strip()) or re.search(r'(.{3,})\1{4}', value) or '�' in value:
                    status = 'blocked'
                elif text == value:
                    status = 'unchanged' if any(WORDS.search(s) for s, fixed in fields(text) if not fixed) else 'literal'
                elif TOKEN.search(text):
                    status = 'check-context'
            stats[status] = stats.get(status, 0) + 1
            file.write(json.dumps([index, text, value, status], ensure_ascii=False) + '\n')
    print(lang, len(entries), stats)
    (out / 'inventory.json').write_text(json.dumps(inventory, ensure_ascii=False))

if __name__ == '__main__':
    generate(sys.argv[1], json.loads(Path('inventory.json').read_text()))

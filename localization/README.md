# Aurin translation catalog

Run npm ci with Node 22 or later. No account or network is needed after installation.

- npm run l10n summarizes coverage.
- node localization/catalog.mjs export prints the full JSON inventory with source references, ambiguous iOS keys and dynamic call sites.
- node localization/catalog.mjs missing de prints untranslated pairs. Substitute fr or es.
- node --test tests/localization-catalog.test.mjs validates the checked-in translations against current sources.

Keep translations.json as an array of objects. Copy cs and en exactly, omit refs, and add de, fr or es as each translation becomes available. Omit unfinished languages. Check references before translating ambiguous terms. A changed or removed source pair requires review of its existing translations. Keep printf arguments and literal %% intact. Number reordered arguments explicitly.

This is a draft inventory for migration. It reads the shared iOS English Localizable.strings and direct calls to L imported from lang.js in top-level src/*.js. Identical Czech/English pairs share one draft. Split context-dependent meanings into stable identifiers before runtime integration. Resolve conflicting iOS keys before generating resources. Other resources, plural rules, dynamic phrases, private prompts, website and store copy need separate review. No language is enabled by this tool.

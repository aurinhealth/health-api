# Aurin translation catalog

Run npm ci with Node 22 or later. No account or network is needed after installation.

- npm run l10n summarizes coverage.
- node localization/catalog.mjs export prints the full JSON inventory with source references, ambiguous iOS keys and dynamic call sites.
- node localization/catalog.mjs missing de prints untranslated pairs. Substitute fr or es.
- node --test tests/localization-catalog.test.mjs validates the checked-in translations against current sources.

Keep translations.json as an array of objects. Copy cs and en exactly, omit refs, and add de, fr or es as each translation becomes available. Omit unfinished languages. Check references before translating ambiguous terms. A changed or removed source pair requires review of its existing translations; until then the pair is skipped, falls back to English and shows up under npm run l10n, so editing a text never blocks another pull request. One catalog serves main and the release branch, so keep pairs that only one of them uses. Keep printf arguments and literal %% intact. Number reordered arguments explicitly.

## Review every language, including Czech and English

Read each line where it appears. Keep a button short enough to scan. For an error, say what failed and offer a next step only if it works. Write each language as a native speaker would, keeping the facts, units, tone and feature names intact. In Czech, address the reader informally. Cut filler, generic promises and repeated conclusions. Check the surrounding screen for repetitive wording and unnecessary emphasis. Keep useful formatting and natural turns of phrase. See the [editorial checklist](https://humanizeai.com/blog/wikipedias-signs-of-ai-writing-list-plus-a-prompt-you-can-turn-into-a-skill/).

Keep the original cs and en as lookup keys. Add optional csDraft or enDraft only where the copy needs editing. The export includes these suggestions alongside the originals for review. For Gemini review, use only product copy and mock screens with fictional data. Check line breaks on the target screen. Never send user data. When adopting an edit, update the source and its lookup pair together, remove the adopted draft and review the other languages again.

This is a draft inventory for migration. It reads the shared iOS English Localizable.strings and direct calls to L imported from lang.js in top-level src/*.js. Identical Czech/English pairs share one draft. Split context-dependent meanings into stable identifiers before runtime integration. Resolve conflicting iOS keys before generating resources. Other resources, plural rules, dynamic phrases, private prompts, website and store copy need separate review. No language is enabled by this tool.

## Build a test copy

From the repository root after npm ci, use Python 3.10+ and Node 22+.

    python3 localization/preview.py ../aurin-preview
    python3 localization/check_preview.py ../aurin-preview

Choose a new output directory. The Aurin language preview workflow also builds this artifact. Only copy the contents of its preview/ directory into a disposable checkout of this same commit. Regenerate the Xcode project there and run Debug, with a local development Worker for server translations. Do not deploy the overlay or archive it for distribution. System permissions follow the device language. Test the watch separately.

The catalog status and missing commands measure the manual glossary only. The preview prefers those entries over the drafts in drafts/{language}.json. These files map a hash of the source and context (see identity in preview.py) to a translation and a review state. State reviewed marks a translation rewritten by a localizer from the English, Czech and screen context, following GUIDE.md, and checked for placeholders, numbers, informal address and dropped sentences. Plain printf arguments keep their order; numbered ones and {0} may move, and a number may use the local decimal or thousands separator. Review the generated language JSONL alongside inventory.json. Promote approved static pairs to translations.json. The manual Aurin translation drafts workflow creates new candidate JSONL files using pinned Helsinki-NLP models without overwriting edits. No translation API or user records are involved.

Missing, outdated or invalid entries fall back to English and fail the preview check. Empty source strings are skipped. The preview uses the iOS meaning of Z fotky. The server matches both source strings. Dynamic templates are for review only. Some computed phrases have no complete template. Older bilingual branches still use English in preview; AI texts follow the preview language through previewLang() and the private aiLanguageNote. Review unchanged terms, plural forms, sentence fragments, permission wording, and text fit before release. The review files flag candidates, not an exhaustive list of issues.

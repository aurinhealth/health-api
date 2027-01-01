# Icons kept for later

Drawn for the Roadmap update, held back from the app: the Záře (`glow-*`) and Prstenec (`ring-*`)
styles, 11 icons each, and 13 more Aurin Pro icons (`pro-*`). They sit outside `Aurin/`, so the
app does not bundle them.

To bring one back, move its `AppIcon-*.appiconset` folder into `Aurin/Resources/Assets.xcassets/` and its
preview into `IconPreview/` there, add it to `AppIconChoice.sections` or `AppIconChoice.proIcons`
(`Screens/SettingsPages/SettingsAppIcon.swift`) and update `tests/app-icons.test.mjs` and
`AurinTests/AppIconTests.swift`.

Since 1.2 the app has one icon per sport (17 December 2026), so the styles would come back only as a new decision.

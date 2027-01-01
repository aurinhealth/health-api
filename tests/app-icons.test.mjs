// Settings → Ikona aplikace (ios-native/Aurin/Screens/SettingsPages/SettingsAppIcon.swift):
// every alternate icon has its 1024 px icon set and its picker preview, and the other way round.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const assets = new URL("../ios-native/Aurin/Resources/Assets.xcassets/", import.meta.url);
const ids = dir => readdirSync(new URL(dir, assets)).filter(name => !name.endsWith(".json"));
const icons = ids(".").filter(name => name.startsWith("AppIcon-")).map(name => name.slice("AppIcon-".length, -".appiconset".length));
const previews = ids("IconPreview/").map(name => name.slice(0, -".imageset".length));
// Výchozí: the main icon's own looks (Tmavá, Bílá, Sklo), some with dark and tinted variants.
const mains = ["dark", "white", "glass"];
// One icon per sport, one per season and two for Pro, each light, dark and tinted (Petr, 17 and 31 Dec 2026, 1 Jan 2027).
const sports = ["badge-ride", "badge-run", "badge-swim", "badge-gym"];
const seasons = ["season-spring", "season-summer", "season-autumn", "season-winter"];
const pros = ["pro-aurora", "pro-midnight"];

// PNG width and height from the IHDR chunk.
const pngSize = url => {
  const png = readFileSync(url);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test("every alternate icon has a preview and every preview but the main icon an icon", () => {
  assert.deepEqual([...icons].sort(), previews.filter(id => id !== "default").sort());
  assert.ok(previews.includes("default"));
});

test("the icon sets and previews name their PNG and have the sizes Xcode expects", () => {
  for (const id of mains) {
    const contents = JSON.parse(readFileSync(new URL(`AppIcon-${id}.appiconset/Contents.json`, assets), "utf8"));
    assert.equal(contents.images[0].filename, `appicon-${id}.png`, id);
    for (const image of contents.images) assert.deepEqual(pngSize(new URL(`AppIcon-${id}.appiconset/${image.filename}`, assets)), [1024, 1024], image.filename);
  }
  for (const id of [...sports, ...seasons, ...pros]) {
    const dir = new URL(`AppIcon-${id}.appiconset/`, assets);
    const { images } = JSON.parse(readFileSync(new URL("Contents.json", dir), "utf8"));
    assert.deepEqual(images.map(i => [i.filename, i.appearances?.[0].value]), [[`${id}.png`, undefined], [`${id}-dark.png`, "dark"], [`${id}-tinted.png`, "tinted"]], id);
    for (const image of images) assert.deepEqual(pngSize(new URL(image.filename, dir)), [1024, 1024], image.filename);
  }
  for (const id of previews) {
    const dir = new URL(`IconPreview/${id}.imageset/`, assets);
    const contents = JSON.parse(readFileSync(new URL("Contents.json", dir), "utf8"));
    assert.deepEqual(contents.images, [{ filename: `${id}.png`, idiom: "universal", scale: "3x" }], id);
    assert.deepEqual(pngSize(new URL(`${id}.png`, dir)), [192, 192], id);
  }
});

test("the picker's sport, season and Pro icons all have icons", () => {
  const swift = readFileSync(new URL("../ios-native/Aurin/Screens/SettingsPages/SettingsAppIcon.swift", import.meta.url), "utf8");
  const picked = [...swift.matchAll(/AppIconChoice\(id: "((?:badge|season)-[a-z-]+)"/g)].map(m => m[1]);
  assert.deepEqual(picked, [...sports, ...seasons]);
  const pro = [...swift.slice(swift.indexOf("static let proIcons")).split("\n    ]")[0].matchAll(/\("([a-z-]+)", "/g)].map(m => "pro-" + m[1]);
  assert.deepEqual(pro, pros);
  assert.deepEqual([...icons].sort(), [...mains, ...sports, ...seasons, ...pro].sort());
});

// Záře, Prstenec and the 13 later Pro icons are kept for a later update, outside the app.
test("the icons kept for later stay out of the asset catalog", () => {
  const later = new URL("../ios-native/IconsLater/", import.meta.url);
  const kept = readdirSync(later).filter(name => name.startsWith("AppIcon-")).map(name => name.slice("AppIcon-".length, -".appiconset".length));
  assert.equal(kept.length, 35);
  for (const id of kept) {
    assert.ok(!icons.includes(id), id);
    assert.ok(readdirSync(new URL("IconPreview/", later)).includes(`${id}.imageset`), id);
  }
});

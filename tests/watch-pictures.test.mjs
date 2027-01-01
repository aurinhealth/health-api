import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";

// The watch draws PNG and JPEG copies of the iPhone's pictures (W.picture in AurinWatch/WatchLook.swift).
const ios = new URL("../ios-native/", import.meta.url);

test("every drink, plan and plate picture of the iPhone has its copy for the watch", () => {
  const names = ["Drinks", "Plans", "DrinkGoal"].flatMap(folder => readdirSync(new URL(`Aurin/Resources/${folder}/`, ios)))
    .concat(readdirSync(new URL("Aurin/Resources/Gear/", ios)).filter(name => /^gear-(main-(kg|lb)|barbell-bg)/.test(name)))
    .filter(name => name.endsWith(".webp")).map(name => name.slice(0, -5));
  assert.ok(names.length > 40);
  const missing = names.filter(name => !["png", "jpg"].some(type => existsSync(new URL(`AurinWatch/Pictures/${name}.${type}`, ios))));
  assert.deepEqual(missing, []);
});

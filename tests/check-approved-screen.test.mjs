import { test } from "node:test";
import assert from "node:assert/strict";
import { approvedScreen, changedScreens } from "../scripts/check-approved-screen.mjs";

test("only the app's screens, look, watch and widgets need an approved screen", () => {
  assert.deepEqual(changedScreens([
    "ios-native/Aurin/Screens/TodayView.swift",
    "ios-native/Aurin/Design/Palette.swift",
    "ios-native/AurinWatch/TodayWatch.swift",
    "ios-native/Aurin/App/RootView.swift",
    "ios-native/Shared/WidgetFaces.swift",
    "ios-native/AurinMorning/MorningViewController.swift",
    "ios-native/Aurin/App/AppModel.swift",
    "ios-native/Aurin/Data/Models.swift",
    "ios-native/AurinTests/SnapshotTests.swift",
    "src/index.js",
  ]), [
    "ios-native/Aurin/Screens/TodayView.swift",
    "ios-native/Aurin/Design/Palette.swift",
    "ios-native/AurinWatch/TodayWatch.swift",
    "ios-native/Aurin/App/RootView.swift",
    "ios-native/Shared/WidgetFaces.swift",
    "ios-native/AurinMorning/MorningViewController.swift",
  ]);
});

test("the line names one or more ids, or says nothing changes for the eye", () => {
  assert.equal(approvedScreen("Text\r\nApproved screen: training-overview\r\nMore"), "training-overview");
  assert.equal(approvedScreen("- **Approved screen:** `today`, `weight-sheet`"), "today, weight-sheet");
  assert.equal(approvedScreen("approved screen: No visual change."), "no visual change");
  assert.equal(approvedScreen("**Approved screen**: today."), "today");
  assert.equal(approvedScreen("Approved screen: no visual changes"), "no visual change");
});

test("a screen outside the list names what the owner approved instead", () => {
  assert.equal(approvedScreen("Approved screen: none, food mockup v10 of 26 Nov"), "none, food mockup v10 of 26 Nov");
  assert.equal(approvedScreen("Approved screen: none - food mockup v10"), "none, food mockup v10");
  for (const line of ["none", "none,", "none, <what the owner approved instead>"]) {
    assert.equal(approvedScreen(`Approved screen: ${line}`), null, line);
  }
});

test("a missing, empty, commented or unfilled line fails", () => {
  for (const body of [undefined, null, "", "Approved screen:", "Approved screen:\nNext line",
    "<!-- Approved screen: today -->", "Approved screen: <id>", "Approved screen: tbd", "Approved screen: yes", "Approved screen: looks fine to me"]) {
    assert.equal(approvedScreen(body), null, String(body));
  }
});

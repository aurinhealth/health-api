import Foundation
import XCTest
@testable import Aurin

final class FoodHouseholdShoppingTests: XCTestCase {
    func testLocalMemberPortionFactorsAndAwayBehavior() {
        let small = LocalHouseholdMember(name: "Terka", kind: .adult(.small))
        let medium = LocalHouseholdMember(name: "Petr", kind: .adult(.medium))
        let large = LocalHouseholdMember(name: "Honza", kind: .adult(.large))
        XCTAssertEqual(small.factor, 0.80, accuracy: 0.001)
        XCTAssertEqual(medium.factor, 1.00, accuracy: 0.001)
        XCTAssertEqual(large.factor, 1.25, accuracy: 0.001)

        let child1 = LocalHouseholdMember(name: "Kája", kind: .child(.age4to6))
        let child2 = LocalHouseholdMember(name: "Tomáš", kind: .child(.age7to10))
        let child3 = LocalHouseholdMember(name: "Ema", kind: .child(.age11to14))
        let child4 = LocalHouseholdMember(name: "Lukáš", kind: .child(.age15plus))
        XCTAssertEqual(child1.factor, 0.55, accuracy: 0.001)
        XCTAssertEqual(child2.factor, 0.70, accuracy: 0.001)
        XCTAssertEqual(child3.factor, 0.90, accuracy: 0.001)
        XCTAssertEqual(child4.factor, 1.00, accuracy: 0.001)

        XCTAssertEqual(small.effectiveFactor, 0.80, accuracy: 0.001)
        let awayMember = LocalHouseholdMember(name: "Terka", kind: .adult(.large), avoid: ["milk"], away: true)
        XCTAssertEqual(awayMember.factor, 1.25, accuracy: 0.001)
        XCTAssertEqual(awayMember.effectiveFactor, 0.0, accuracy: 0.001)
    }

    func testExtraExcludeTokensDeviceOnlyFiltering() throws {
        let suiteName = "aurin.test.localHousehold.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let active1 = LocalHouseholdMember(name: "Katka", kind: .adult(.small), avoid: [" Milk ", "i:peanuts_roasted", "pork"])
        let active2 = LocalHouseholdMember(name: "Tomáš", kind: .child(.age7to10), avoid: ["milk", "Eggs", "i:hazelnut"])
        let away = LocalHouseholdMember(name: "Babička", kind: .adult(.medium), avoid: ["gluten", "fish"], away: true)
        LocalHouseholdStore.saveMembers([active1, active2, away], to: defaults)

        let tokens = LocalHouseholdStore.extraExcludeTokens(from: defaults)
        XCTAssertEqual(tokens, ["milk", "i:peanuts_roasted", "pork", "eggs", "i:hazelnut"])
        XCTAssertFalse(tokens.contains("gluten"))
        XCTAssertFalse(tokens.contains("fish"))
    }

    @MainActor
    func testNonAurinMembersExcludedFromSettingsBackup() {
        XCTAssertFalse(SettingsBackup.keys.contains(LocalHouseholdStore.storageKey))
    }

    func testRecipePortionBreakdownAndFractionalCookScaling() throws {
        let partnerPortions = [
            HouseholdPartnerPortion(name: "Katka", base: 0.8, carb: 0.7, estimated: false)
        ]
        let localChild = LocalHouseholdMember(name: "Tomáš", kind: .child(.age7to10))
        let localAway = LocalHouseholdMember(name: "Babička", kind: .adult(.medium), away: true)

        let portionJson = #"{"side":1.5,"whole":1.2,"kcal":650,"carbs":70,"protein":35,"fat":18}"#
        let myPortion = try JSONDecoder().decode(LibraryRecipe.Portion.self, from: Data(portionJson.utf8))

        let eaters = RecipePortion.eaters(
            meName: "Petr",
            myPortion: myPortion,
            partners: partnerPortions,
            localMembers: [localChild, localAway],
            fallbackHouseholdCount: 1
        )
        XCTAssertEqual(eaters.count, 3)
        XCTAssertEqual(eaters.map(\.name), ["Petr", "Katka", "Tomáš"])

        let rows2 = RecipePortion.breakdown(eaters: Array(eaters.prefix(2)), rawCarbSideGramsPerBaseServing: 80)
        XCTAssertEqual(rows2.map(\.basePercent).reduce(0, +), 100)
        XCTAssertEqual(rows2.first?.carbSideGrams, 95)

        let rows3 = RecipePortion.breakdown(eaters: eaters, rawCarbSideGramsPerBaseServing: 80)
        XCTAssertEqual(rows3.map(\.basePercent).reduce(0, +), 100)
        XCTAssertEqual(rows3[0].carbSideGrams, 95)
        XCTAssertEqual(rows3[1].carbSideGrams, 55)
        XCTAssertEqual(rows3[2].carbSideGrams, 55)

        let fourth = RecipePortion.HouseholdEater(id: "g4", name: "Jana", baseFactor: 0.9, carbFactor: 0.9, estimated: true, isMe: false)
        let rows4 = RecipePortion.breakdown(eaters: eaters + [fourth], rawCarbSideGramsPerBaseServing: nil)
        XCTAssertEqual(rows4.map(\.basePercent).reduce(0, +), 100)
        XCTAssertTrue(rows4.allSatisfy { $0.carbSideGrams == nil })
        XCTAssertEqual(rows4.last?.estimated, true)

        let detailJson = """
        {
          "id": "r1",
          "title": "Kuře s rýží",
          "total_min": 30,
          "servings_base": 2,
          "allergens": [],
          "components": [
            {"role": "base", "items": [{"display": "kuřecí prsa 300 g", "grams": 300, "name": "kuřecí prsa", "pantry": false}]},
            {"role": "carb", "items": [{"display": "rýže 160 g", "grams": 160, "name": "rýže", "pantry": false}]}
          ],
          "phases": [],
          "nutrition_per_serving": {"kcal": 500, "protein": 40, "carbs": 50, "fat": 12}
        }
        """
        let detail = try JSONDecoder().decode(LibraryRecipeDetail.self, from: Data(detailJson.utf8))
        XCTAssertEqual(RecipePortion.rawCarbSideGrams(detail) ?? 0, 80, accuracy: 0.001)

        let scaled = RecipePortion.cook(detail, servings: 2.7, carbServings: 2.7)
        XCTAssertEqual(scaled.count, 2)
        // 300 * (2.7 / 2) = 405 g, 160 * (2.7 / 2) = 216 -> 215 g
        XCTAssertTrue(scaled[0].contains("405"))
        XCTAssertTrue(scaled[1].contains("215"))
    }

    func testShoppingAtHomePieceCountsTinsAndShareText() throws {
        let partial = ShoppingAtHome.state(neededGrams: 500, haveGrams: 200, checked: false)
        XCTAssertEqual(partial.remainingGrams, 300, accuracy: 0.001)
        XCTAssertFalse(partial.isFullyCoveredAtHome)
        XCTAssertTrue(partial.isPartiallyAtHome)

        let covered = ShoppingAtHome.state(neededGrams: 500, haveGrams: 500, checked: false)
        XCTAssertEqual(covered.remainingGrams, 0, accuracy: 0.001)
        XCTAssertTrue(covered.isFullyCoveredAtHome)
        XCTAssertFalse(covered.isPartiallyAtHome)

        let eggJson = #"{"k":"eggs","name":"Vejce","grams":330,"unitKey":"egg","gramPerUnit":55}"#
        let eggItem = try JSONDecoder().decode(ShoppingList.Item.self, from: Data(eggJson.utf8))
        let oneEgg = ShoppingAtHome.formatQuantity(item: eggItem, remainingGrams: 55)
        let threeEggs = ShoppingAtHome.formatQuantity(item: eggItem, remainingGrams: 165)
        let sixEggs = ShoppingAtHome.formatQuantity(item: eggItem, remainingGrams: 330)
        if !L10n.isEnglish {
            XCTAssertEqual(oneEgg, "1 vejce")
            XCTAssertEqual(threeEggs, "3 vejce")
            XCTAssertEqual(sixEggs, "6 vajec")
        }

        let garlicJson = #"{"k":"garlic","name":"Česnek","grams":20,"unitKey":"clove","gramPerUnit":5}"#
        let garlicItem = try JSONDecoder().decode(ShoppingList.Item.self, from: Data(garlicJson.utf8))
        if !L10n.isEnglish {
            XCTAssertEqual(ShoppingAtHome.formatQuantity(item: garlicItem, remainingGrams: 5), "1 stroužek")
            XCTAssertEqual(ShoppingAtHome.formatQuantity(item: garlicItem, remainingGrams: 15), "3 stroužky")
            XCTAssertEqual(ShoppingAtHome.formatQuantity(item: garlicItem, remainingGrams: 25), "5 stroužků")
        }

        let tinItem = try JSONDecoder().decode(
            ShoppingList.Item.self,
            from: Data(#"{"k":"beans","name":"Fazole","grams":400,"tin":{"size":400,"unit":"g","drained":true}}"#.utf8)
        )
        let qty = ShoppingAtHome.formatQuantity(item: tinItem, remainingGrams: 400)
        if !L10n.isEnglish {
            XCTAssertEqual(qty, "400\u{00A0}g, 2 plechovky po 400\u{00A0}g")
        }

        let sections = [
            ShoppingList.Section(key: "veg", title: "Zelenina", items: [eggItem, tinItem])
        ]
        let pantry = [
            ShoppingList.Staple(k: "salt", name: "Sůl"),
            ShoppingList.Staple(k: "oil", name: "Olivový olej")
        ]
        let share = ShoppingAtHome.shareText(
            sections: sections,
            pantry: pantry,
            haveGrams: ["beans": 400],
            checked: [],
            pantryToBuy: ["oil"]
        )
        let unwrappedShare = try XCTUnwrap(share)
        XCTAssertTrue(unwrappedShare.contains("Vejce"))
        XCTAssertFalse(unwrappedShare.contains("Fazole"))
        XCTAssertTrue(unwrappedShare.contains("Olivový olej"))
        XCTAssertFalse(unwrappedShare.contains("Sůl"))
    }

    func testRemindersReconcilerTwoWaySyncAndUnmanagedSafety() {
        let desired = [
            RemindersReconciler.DesiredReminderItem(key: "eggs", title: "Vejce 6 vajec", notes: "Chlazené", checked: false),
            RemindersReconciler.DesiredReminderItem(key: "rice", title: "Rýže 500 g", notes: "Přílohy", checked: false),
            RemindersReconciler.DesiredReminderItem(key: "milk", title: "Mléko 1000 ml", notes: "Chlazené", checked: false)
        ]
        let existing = [
            // User checked eggs in Apple Reminders -> should pull into Aurin.
            RemindersReconciler.ReminderSnapshot(identifier: "id-eggs", externalIdentifier: "ext-eggs", title: "Vejce 6 vajec", isCompleted: true),
            // Quantity changed in Aurin for rice -> should update title.
            RemindersReconciler.ReminderSnapshot(identifier: "id-rice", externalIdentifier: "ext-rice", title: "Rýže 300 g", isCompleted: false),
            // Covered at home / dropped from desired -> Aurin-managed item removed.
            RemindersReconciler.ReminderSnapshot(identifier: "id-oats", externalIdentifier: "ext-oats", title: "Vločky 200 g", isCompleted: false),
            // Manually added by user in Apple Reminders (NOT in knownMap) -> NEVER touched or deleted.
            RemindersReconciler.ReminderSnapshot(identifier: "id-manual", externalIdentifier: "ext-manual", title: "Koupit květiny", isCompleted: false)
        ]
        let knownMap = [
            "eggs": "ext-eggs",
            "rice": "ext-rice",
            "oats": "ext-oats"
        ]
        let prevChecked = [
            "eggs": false,
            "rice": false
        ]

        let plan = RemindersReconciler.reconcile(
            desired: desired,
            existing: existing,
            knownMap: knownMap,
            previousChecked: prevChecked
        )

        XCTAssertEqual(plan.toCreate.map(\.key), ["milk"])
        XCTAssertEqual(plan.checkedChangesFromReminders, ["eggs": true])
        XCTAssertEqual(plan.toUpdate.map(\.key), ["rice"])
        XCTAssertEqual(plan.toUpdate.first?.title, "Rýže 500 g")
        XCTAssertEqual(plan.toDeleteIdentifiers, ["id-oats"])
        XCTAssertFalse(plan.toDeleteIdentifiers.contains("id-manual"))
        XCTAssertFalse(plan.toUpdate.contains { $0.identifier == "id-manual" })
        XCTAssertNil(plan.nextMap["oats"])
    }

    func testHouseholdInviteDeepLinkAndUniversalLinkRoutes() throws {
        let token = "AbC123_xyz98"
        let universal = try XCTUnwrap(URL(string: "https://aurin.health/h/\(token)"))
        let universalRoute = try XCTUnwrap(AppRoute(url: universal))
        XCTAssertEqual(universalRoute, .householdInvite(token))
        XCTAssertEqual(universalRoute.tab, .food)

        let custom = try XCTUnwrap(URL(string: "aurin://open/household/\(token)"))
        let customRoute = try XCTUnwrap(AppRoute(url: custom))
        XCTAssertEqual(customRoute, .householdInvite(token))
        XCTAssertEqual(customRoute.tab, .food)

        let tooShort = try XCTUnwrap(URL(string: "https://aurin.health/h/abc"))
        XCTAssertNil(AppRoute(url: tooShort))
        let badChars = try XCTUnwrap(URL(string: "https://aurin.health/h/invalid!token"))
        XCTAssertNil(AppRoute(url: badChars))
        XCTAssertFalse(AppRoute.isInviteToken("short"))
        XCTAssertTrue(AppRoute.isInviteToken("valid_Token-1234"))
    }

    func testFoodWorkoutTimelineRelationAndWireDecoding() throws {
        let meals = [
            (name: "Snídaně", time: "08:00"),
            (name: "Oběd", time: "12:30"),
            (name: "Svačina", time: "16:30"),
            (name: "Večeře", time: "19:30")
        ]
        let rel = FoodWorkoutTimeline.relation(workoutTime: "14:30", durationMinutes: 90, meals: meals)
        XCTAssertEqual(rel.beforeMeal, "Oběd")
        XCTAssertEqual(rel.afterMeal, "Svačina")
        XCTAssertNotNil(rel.caption)

        let fuelJson = #"{"eatKcal":320,"carbsPerHour":60,"eatKcalPerHour":240,"drinkMlPerHour":600}"#
        let fuel = try JSONDecoder().decode(FoodWorkout.Fuel.self, from: Data(fuelJson.utf8))
        XCTAssertEqual(fuel.eatKcal, 320)
        XCTAssertEqual(fuel.carbsPerHour, 60)
        XCTAssertEqual(fuel.eatKcalPerHour, 240)
        XCTAssertEqual(fuel.drinkMlPerHour, 600)

        let foodJson = """
        {
          "date": "2026-12-07",
          "kcal": 1800,
          "target": 2400,
          "trainingBonus": 300,
          "sentence": null,
          "macros": {
            "protein": {"eaten": 90, "target": 140},
            "carbs": {"eaten": 180, "target": 280},
            "fat": {"eaten": 60, "target": 75}
          },
          "meals": [],
          "water": {"ml": 1500, "target": 2500},
          "household": 2,
          "householdInfo": {"linked": true, "id": "hh-1", "cookOften": "twice", "partners": [{"name": "Katka"}]}
        }
        """
        let snap = try JSONDecoder().decode(FoodSnapshot.self, from: Data(foodJson.utf8))
        XCTAssertEqual(snap.householdInfo?.linked, true)
        XCTAssertEqual(snap.householdInfo?.partners.map(\.name), ["Katka"])

        let recipeJson = """
        {
          "id": "rec-1",
          "title": "Losos",
          "slot": "dinner",
          "minutes": 25,
          "allergens": ["fish"],
          "kcal": 550,
          "protein": 38,
          "carbs": 42,
          "fat": 22,
          "partnerPortions": [{"name": "Katka", "base": 0.85, "carb": 0.75, "estimated": false}]
        }
        """
        let recipe = try JSONDecoder().decode(LibraryRecipe.self, from: Data(recipeJson.utf8))
        XCTAssertEqual(recipe.partnerPortions?.count, 1)
        XCTAssertEqual(recipe.partnerPortions?.first?.name, "Katka")
        XCTAssertEqual(recipe.partnerPortions?.first?.base ?? 0, 0.85, accuracy: 0.001)
    }
}

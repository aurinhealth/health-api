import XCTest
@testable import Aurin

/// The picture in a food's row comes from its name (Design/FoodPicture.swift).
final class FoodPictureTests: XCTestCase {
    func testPictureByName() throws {
        let pictures = try XCTUnwrap(FoodPicture.shared)
        for (name, picture) in [
            // The basic foods by their whole names, in both languages.
            ("Coffee, brewed", "coffee"), ("Káva, překapávaná", "coffee"), ("Cherry tomatoes", "cherry-tomatoes"),
            // A dish decides over what is in it, and what comes before "with" over what comes after.
            ("Chicken soup", "soup"), ("Kuřecí polévka", "soup"), ("Rýže s kuřecím masem", "rice"),
            ("Ovesná kaše s jogurtem", "porridge"), ("Řecký jogurt bílý", "greek-yogurt"), ("Banana bread", "cake"),
            ("Rice cakes with peanut butter", "rice-cake"), ("Sugar free cola", "cola"),
            ("Butter chicken", "ready-meal"), ("Kuřecí šunka", "ham"),
            // Other languages the app speaks.
            ("Hähnchenbrust mit Reis", "chicken-breast"), ("Œufs brouillés", "scrambled-eggs"),
            // Only its kind, or nothing.
            ("Čokoládová tyčinka", "sweets"), ("Xyz 123", "plate"), ("", "plate")
        ] {
            XCTAssertEqual(pictures.id(name), picture, name)
        }
        XCTAssertEqual(pictures.id("Sunday special", own: true), "ready-meal", "an own meal is a full plate")
    }

    @MainActor func testEveryPictureIsInTheApp() throws {
        let pictures = try XCTUnwrap(FoodPicture.shared)
        let all = [pictures.names, pictures.dishes, pictures.foods, pictures.kinds].flatMap(\.values) + [FoodPicture.plate, FoodPicture.meal]
        for id in Set(all) { XCTAssertNotNil(FoodThumb.image(id), id) }
    }
}

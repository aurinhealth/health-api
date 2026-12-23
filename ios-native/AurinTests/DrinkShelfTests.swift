import XCTest
@testable import Aurin

@MainActor
final class DrinkShelfTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "DrinkShelfTests"

    override func setUp() {
        super.setUp()
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    private var ids: [String] { DrinkPrefs.shelf(in: defaults).map(\.id) }

    func testNewUserStartsWithThree() {
        DrinkPrefs.settle(defaults)
        XCTAssertEqual(ids, ["water.330", "water.750", "coffee.200"])
        // Signing in later and starting the app again changes nothing.
        defaults.set(7, forKey: AvatarStore.idKey)
        DrinkPrefs.settle(defaults)
        XCTAssertEqual(ids, ["water.330", "water.750", "coffee.200"])
    }

    /// Amounts left by an account that signed out are not the next one's buttons.
    func testAmountsAloneDoNotBringTheOldButtons() {
        DrinkPrefs.settle(defaults)
        defaults.set("300,400", forKey: DrinkPrefs.amountsKey("tea"))
        XCTAssertEqual(ids, ["water.330", "water.750", "coffee.200"])
    }

    func testWhoNeverSetThemKeepsTheOldButtons() {
        defaults.set(7, forKey: AvatarStore.idKey)
        DrinkPrefs.settle(defaults)
        XCTAssertEqual(ids, ["water.250", "water.500", "coffee.200", "tea.250"])
    }

    func testEightChosenDrinksAllStay() {
        defaults.set("water,tea,coffee,juice,milk,sport,wine", forKey: DrinkPrefs.favoritesKey)
        defaults.set("300,400,500", forKey: DrinkPrefs.amountsKey("tea"))
        let old = ["water.250", "water.500", "tea.300", "tea.400", "coffee.200", "juice.250", "milk.250", "sport.500"]
        XCTAssertEqual(ids, old, "a backup from an older version, before anything was written")
        DrinkPrefs.settle(defaults)
        XCTAssertEqual(ids, old)
        // Changing one leaves the other seven as they are.
        var shelf = DrinkPrefs.shelf(in: defaults)
        shelf[2] = DrinkPreset(drink: DrinkChoice.find("espresso")!, ml: 60)
        DrinkPrefs.save(shelf, in: defaults)
        XCTAssertEqual(ids, ["water.250", "water.500", "espresso.60", "tea.400", "coffee.200", "juice.250", "milk.250", "sport.500"])
        XCTAssertEqual(DrinkPrefs.shelf(in: defaults)[2].kind, "coffee", "espresso is logged as coffee")
    }

    func testEveryOldDrinkHasAPlaceAndAPicture() {
        for kind in DrinkKind.all { XCTAssertNotNil(DrinkChoice.find(kind.id), kind.id) }
        for drink in DrinkChoice.all {
            XCTAssertNotNil(DrinkKind.find(drink.kind), drink.id)
            XCTAssertNotNil(DrinkPicture.image(drink.picture), drink.picture)
            XCTAssertTrue(drink.usual.allSatisfy(drink.range.contains), drink.id)
            XCTAssertTrue(drink.usual.contains(drink.start), drink.id)
        }
    }

    func testDamagedValueFallsBack() {
        defaults.set("water:,nothing:5,x", forKey: DrinkPrefs.shelfKey)
        XCTAssertEqual(ids, ["water.330", "water.750", "coffee.200"])
    }

    func testScaleStepsAndStops() throws {
        let water = DrinkChoice.find("water")!
        XCTAssertEqual(water.stepped(330, by: 1, imperial: false), 340)
        XCTAssertEqual(water.stepped(1000, by: 1, imperial: false), 1000)
        // An older button outside today's range moves by one step, it does not jump.
        let tea = try XCTUnwrap(DrinkChoice.find("tea"))
        XCTAssertEqual(tea.stepped(1000, by: 1, imperial: false), 1000)
        XCTAssertEqual(tea.stepped(1000, by: -1, imperial: false), 990)
        XCTAssertEqual(water.stepped(60, by: -1, imperial: false), 50)
        XCTAssertEqual(water.stepped(100, by: -1, imperial: false), 100)
        XCTAssertEqual(water.snap(338, imperial: false), 330)
        XCTAssertEqual(water.snap(345, imperial: false), 350)
        XCTAssertEqual(water.stepped(237, by: 1, imperial: true), 266, "9 fl oz after 8")
    }

    func testStar() {
        let three = DrinkPrefs.firstShelf
        XCTAssertEqual(DrinkPrefs.toggle("tea", ml: 250, on: three).map(\.id), ["water.330", "water.750", "coffee.200", "tea.250"])
        XCTAssertEqual(DrinkPrefs.toggle("water", ml: 250, on: three).map(\.id), ["coffee.200"])
        let one = [DrinkPreset(kind: "coffee", ml: 200)]
        XCTAssertEqual(DrinkPrefs.toggle("coffee", ml: 200, on: one), one, "the last drink stays")
        let full = Array(repeating: DrinkPreset(kind: "water", ml: 250), count: 8)
        XCTAssertEqual(DrinkPrefs.toggle("tea", ml: 250, on: full), full, "at most eight")
    }

    func testShelfGoesWithTheAccount() {
        XCTAssertTrue(SettingsBackup.kept(DrinkPrefs.shelfKey))
        XCTAssertTrue(SettingsBackup.kept(DrinkPrefs.glassKey))
    }
}

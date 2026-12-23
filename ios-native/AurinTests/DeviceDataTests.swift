import XCTest
@testable import Aurin

/// What a link may carry, which links an answer of the coach keeps, and the
/// files that must not stay on the phone.
@MainActor
final class DeviceDataTests: XCTestCase {
    func testLinksCarryOnlyRealDaysSportsAndMuscles() {
        let today = AppModel.localDate(Date())
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/gym/2026-10-30")!), .gym("2026-10-30"))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/gym/2026-10-30%26x%3Dy")!), .gym(today))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/gym/..%2F..%2FLibrary%2Foutbox")!), .gym(today))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/journal/2026-10-29")!), .journal("2026-10-29"))
        if case .journal(let day)? = AppRoute(url: URL(string: "aurin://open/journal/2026-1o-29")!) {
            XCTAssertTrue(AppRoute.isDay(day))
        } else {
            XCTFail("the journal opens on yesterday")
        }
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/library/run")!), .workoutLibrary("run"))
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/library/nope")!), .library)
        XCTAssertEqual(AppRoute(url: URL(string: "aurin://open/muscle/upper_back")!), .muscle("upper_back"))
        XCTAssertNil(AppRoute(url: URL(string: "aurin://open/muscle/quads%26id%3Dx")!))
        XCTAssertFalse(AppRoute.isDay("2026-10-3"))
        XCTAssertFalse(AppRoute.isDay("2026/10/30"))
    }

    func testTheGymCacheNamesFilesOnlyByDays() {
        let day = GymDay(date: "x", values: [[.string("WORK")]], cancelled: nil)
        GymDayCache.save(day, date: "../outbox")
        XCTAssertNil(GymDayCache.load(date: "../outbox"))
        XCTAssertFalse(FileManager.default.fileExists(atPath: FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "outbox.json").path))
    }

    func testCoachLinksStayOnlyToAurin() {
        let text = CoachMarkdown.inline("[Plán](https://aurin.health/t/Ab3dEf7hJk), [účet](https://evil.example/login), [app](otherapp://x), [http](http://aurin.health/)")
        let links = text.runs.compactMap(\.link)
        XCTAssertEqual(links, [URL(string: "https://aurin.health/t/Ab3dEf7hJk")!])
        // The words stay.
        XCTAssertEqual(String(text.characters), "Plán, účet, app, http")
    }

    func testOnlyAVideoIdMakesThePlayer() {
        XCTAssertTrue(YouTubePlayer.isVideoId("dQw4w9WgXcQ"))
        XCTAssertTrue(YouTubePlayer.isVideoId("a-b_c-d_e-f"))
        XCTAssertFalse(YouTubePlayer.isVideoId("dQw4w9WgXc\""))
        XCTAssertFalse(YouTubePlayer.isVideoId("short"))
        XCTAssertFalse(YouTubePlayer.isVideoId("dQw4w9<WgXc"))
    }

    func testTheSignInVerifierIsRandom() {
        let a = AuthService.randomVerifier(), b = AuthService.randomVerifier()
        XCTAssertEqual(a.count, 43)
        XCTAssertNotEqual(a, b)
    }

    func testSigningOutTakesTheExportAndCoachReplies() throws {
        let tmp = FileManager.default.temporaryDirectory
        let export = tmp.appending(path: "aurin-data-2026-10-30.ndjson"), reply = tmp.appending(path: "coach-reply-test.json")
        try Data("{}".utf8).write(to: export)
        try Data("{}".utf8).write(to: reply)
        APIClient.removeExports()
        CoachReplyUpload.sweep(olderThan: 3600)
        XCTAssertFalse(FileManager.default.fileExists(atPath: export.path))
        // A reply still on its way stays at launch; signing out takes it.
        XCTAssertTrue(FileManager.default.fileExists(atPath: reply.path))
        CoachReplyUpload.sweep()
        XCTAssertFalse(FileManager.default.fileExists(atPath: reply.path))
    }

    func testSharedPicturesAndVideosGo() throws {
        let tmp = FileManager.default.temporaryDirectory
        let files = [AccountFiles.temporary("Aurin-today-2026-12-23.png"), AccountFiles.temporary("my-form-1.mov"),
                     tmp.appending(path: "Aurin-today-2026-12-01.png"), tmp.appending(path: "my-form-2.mov")]
        for file in files { try Data("x".utf8).write(to: file) }
        AccountFiles.removeTemporary()
        for file in files { XCTAssertFalse(FileManager.default.fileExists(atPath: file.path), file.lastPathComponent) }
    }

    func testAKeptValueMovesOutOfTheBackedUpSettings() throws {
        let key = "test.accountFiles"
        defer { AccountFiles.forget(key) }
        UserDefaults.standard.set(Data("old".utf8), forKey: key)
        XCTAssertEqual(AccountFiles.kept(key), Data("old".utf8))
        XCTAssertNil(UserDefaults.standard.data(forKey: key))
        XCTAssertEqual(AccountFiles.kept(key), Data("old".utf8))
        let file = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appending(path: key + ".json")
        XCTAssertEqual(try file.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true)
        AccountFiles.forget(key)
        XCTAssertNil(AccountFiles.kept(key))
    }

    /// Signing in as someone else after an expired session cleans as much as signing out.
    func testAnotherAccountFindsNothingOfTheLastOne() {
        let defaults = UserDefaults.standard
        let keys = [AvatarStore.emailKey, AvatarStore.idKey, GeoPlace.recentKey, "coach.defaultGhost", "weekPlan.mode",
                    JournalSwitch.sexKey, JournalSwitch.sexHistoryKey, WorkoutCoachChat.key, MissedPillCard.snoozedKey]
        let before = keys.map { defaults.object(forKey: $0) }
        defer { for (key, value) in zip(keys, before) { defaults.set(value, forKey: key) } }
        let model = AppModel(api: APIClient(baseURL: URL(string: "https://stub.test")!, protocols: [StubServer.self]), demo: true)
        func leave() {
            defaults.set("a@example.com", forKey: AvatarStore.emailKey)
            defaults.set(1, forKey: AvatarStore.idKey)
            defaults.set(Data("[]".utf8), forKey: GeoPlace.recentKey)
            defaults.set(true, forKey: "coach.defaultGhost")
            defaults.set("own", forKey: "weekPlan.mode")
            defaults.set(true, forKey: JournalSwitch.sexKey)
            defaults.set(true, forKey: JournalSwitch.sexHistoryKey)
            defaults.set(["date": "2026-12-23", "chatId": 1], forKey: WorkoutCoachChat.key)
            defaults.set(1.0, forKey: MissedPillCard.snoozedKey)
        }
        leave()
        model.checkAccount((name: nil, email: "a@example.com", id: 1))
        XCTAssertNotNil(defaults.object(forKey: GeoPlace.recentKey), "the same account keeps its things")
        XCTAssertEqual(defaults.string(forKey: "weekPlan.mode"), "own")
        model.checkAccount((name: nil, email: "b@example.com", id: 2))
        for key in keys.dropFirst(2) { XCTAssertNil(defaults.object(forKey: key), key) }
    }

    /// The account confirmed only later: a workout begun since the sign-in is the new one's.
    func testAWorkoutBegunAfterTheSignInIsTheNewAccounts() {
        let signedIn = Date()
        XCTAssertTrue(AppModel.workoutIsNew(begun: signedIn.addingTimeInterval(60), signedIn: signedIn))
        XCTAssertFalse(AppModel.workoutIsNew(begun: signedIn.addingTimeInterval(-60), signedIn: signedIn))
        XCTAssertFalse(AppModel.workoutIsNew(begun: nil, signedIn: signedIn))
        XCTAssertFalse(AppModel.workoutIsNew(begun: signedIn, signedIn: nil), "not known when: it goes")
    }

    func testTheNotesOfTheLastAccountGo() async throws {
        let notes = ExerciseNotes.shared
        try await notes.save("seat 4", for: "Test exercise", api: APIClient(), demo: true)
        XCTAssertEqual(notes.note("Test exercise"), "seat 4")
        AccountCaches.forget()
        XCTAssertNil(notes.note("Test exercise"))
    }

    func testDamagedOutboxCopiesGoWithTheAccount() throws {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let damaged = folder.appending(path: "outbox-damaged-1.json")
        try Data("x".utf8).write(to: damaged)
        OutboxStore.clear()
        XCTAssertFalse(FileManager.default.fileExists(atPath: damaged.path))
    }
}

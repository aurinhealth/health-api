import Foundation

/// The account's files that are neither a cache nor a waiting write: pictures
/// and videos made for a moment, and small values too private for a backup.
enum AccountFiles {
    // MARK: Temporary: a shared picture or workout, the video of My technique

    private static var temporaryDirectory: URL {
        FileManager.default.temporaryDirectory.appending(path: "account", directoryHint: .isDirectory)
    }

    static func temporary(_ name: String) -> URL {
        try? FileManager.default.createDirectory(at: temporaryDirectory, withIntermediateDirectories: true)
        return temporaryDirectory.appending(path: name)
    }

    /// Signing out, deleting the account, and at launch (left by an app that ended).
    static func removeTemporary() {
        try? FileManager.default.removeItem(at: temporaryDirectory)
        // Versions before 1.1.3 kept them beside the folder.
        let root = FileManager.default.temporaryDirectory
        for name in (try? FileManager.default.contentsOfDirectory(atPath: root.path)) ?? []
        where (name.hasPrefix("Aurin-") && name.hasSuffix(".png")) || (name.hasPrefix("my-form-") && name.hasSuffix(".mov")) {
            try? FileManager.default.removeItem(at: root.appending(path: name))
        }
    }

    // MARK: Kept on this phone, never in its backup

    private static func keptURL(_ key: String) -> URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appending(path: key + ".json")
    }

    /// Readable while the phone is locked after its first unlock: the reminders
    /// are planned and a workout goes on then.
    static func keep(_ data: Data, key: String) {
        var url = keptURL(key)
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        guard (try? data.write(to: url, options: .atomic)) != nil else { return }
        // An atomic write makes a new file, so each write marks it again.
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
        UserDefaults.standard.removeObject(forKey: key)
    }

    /// Versions before 1.1.3 kept it in the settings, which are backed up: it moves here when first read.
    static func kept(_ key: String) -> Data? {
        if let data = try? Data(contentsOf: keptURL(key)) { return data }
        guard let old = UserDefaults.standard.data(forKey: key) else { return nil }
        keep(old, key: key)
        return old
    }

    static func forget(_ key: String) {
        try? FileManager.default.removeItem(at: keptURL(key))
        UserDefaults.standard.removeObject(forKey: key)
    }
}

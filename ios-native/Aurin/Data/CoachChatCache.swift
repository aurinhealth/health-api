import Foundation

/// Short-term encrypted local cache of the last 14 days of coach conversations
/// and their opened messages. Lives in the iOS Caches directory (excluded from
/// iCloud backups) with `.complete` file protection (iOS encrypts it with a key
/// that exists only while the phone is unlocked; the coach is read in the app),
/// and is wiped immediately on sign-out, pausing health data, account deletion,
/// or "Re-sync chat history".
enum CoachChatCache {
    static let keepDays = 14

    private static var directory: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appending(path: "coach-chats", directoryHint: .isDirectory)
    }

    private static let lock = NSLock()
    // Guarded by lock: bumped by clear() so in-flight requests before sign-out never write after it.
    nonisolated(unsafe) private static var round = 0
    static var generation: Int { lock.withLock { round } }

    private static func ensureDirectory() {
        var dir = directory
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true,
                                                 attributes: [.protectionKey: FileProtectionType.complete])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? dir.setResourceValues(values)
    }

    private static func write(_ data: Data, to name: String, generation: Int? = nil) {
        lock.lock()
        defer { lock.unlock() }
        if let generation, generation != round { return }
        ensureDirectory()
        let url = directory.appending(path: name)
        try? data.write(to: url, options: [.atomic, .completeFileProtection])
    }

    /// Saves the chats of the last 14 days from `/app/api/assistant/chats` (older
    /// titles never reach the phone's disk) and prunes detail files older than 14 days.
    static func saveList(_ data: Data, chats: [ChatSummary], generation: Int? = nil) {
        if var object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
           let list = object["chats"] as? [[String: Any]] {
            object["chats"] = list.filter { withinWindow($0["updatedAt"] as? String) }
            if let recent = try? JSONSerialization.data(withJSONObject: object) {
                write(recent, to: "list.json", generation: generation)
            }
        }
        prune(keeping: chats)
    }

    /// Loads the cached chat list so the drawer opens in 0 ms, even offline.
    static func loadList() -> [ChatSummary]? {
        struct Response: Decodable { let chats: [ChatSummary]? }
        let url = directory.appending(path: "list.json")
        guard let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Response.self, from: data) else { return nil }
        // An app left closed for weeks: only the window shows, the rest waits for the server.
        return decoded.chats?.filter { withinWindow($0.updatedAt) }
    }

    /// Saves a single chat detail JSON only when its last message falls within the last 14 days.
    static func saveChat(_ data: Data, id: Int, chat: ChatDetail, generation: Int? = nil) {
        guard withinWindow(chat.messages.last?.createdAt) else { return }
        write(data, to: "chat-\(id).json", generation: generation)
    }

    /// Loads a cached chat detail for instant display while the fresh server copy loads.
    static func loadChat(id: Int) -> ChatDetail? {
        struct Response: Decodable { let chat: ChatDetail }
        let url = directory.appending(path: "chat-\(id).json")
        if let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
           let mod = attrs[.modificationDate] as? Date,
           Date().timeIntervalSince(mod) > Double(keepDays) * 86400 {
            try? FileManager.default.removeItem(at: url)
            return nil
        }
        guard let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Response.self, from: data) else { return nil }
        return decoded.chat
    }

    /// A deleted chat goes from the offline list too, not only its messages (audit K16).
    static func removeChat(id: Int) {
        lock.lock()
        defer { lock.unlock() }
        try? FileManager.default.removeItem(at: directory.appending(path: "chat-\(id).json"))
        let list = directory.appending(path: "list.json")
        guard let data = try? Data(contentsOf: list),
              var object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let chats = object["chats"] as? [[String: Any]] else { return }
        object["chats"] = chats.filter { ($0["id"] as? Int) != id }
        if let kept = try? JSONSerialization.data(withJSONObject: object) {
            try? kept.write(to: list, options: [.atomic, .completeFileProtection])
        }
    }

    /// Removes cached detail files that were deleted on the server or whose `updatedAt` is older than 14 days.
    private static func prune(keeping chats: [ChatSummary]) {
        lock.lock()
        defer { lock.unlock() }
        let recentIds = Set(chats.filter { withinWindow($0.updatedAt) }.map { "chat-\($0.id).json" })
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: directory.path) else { return }
        for name in names where name.hasPrefix("chat-") && name.hasSuffix(".json") {
            if !recentIds.contains(name) {
                try? FileManager.default.removeItem(at: directory.appending(path: name))
            }
        }
    }

    /// A time the phone cannot read counts as old: nothing stays past the 14 days by mistake.
    static func withinWindow(_ serverTimestamp: String?) -> Bool {
        guard let text = serverTimestamp else { return false }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        guard let date = f.date(from: text) ?? ISO8601DateFormatter().date(from: text) else { return false }
        return Date().timeIntervalSince(date) <= Double(keepDays) * 86400
    }

    static func clear() {
        lock.lock()
        defer { lock.unlock() }
        round += 1
        try? FileManager.default.removeItem(at: directory)
    }
}

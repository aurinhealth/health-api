import Foundation

/// Short-term encrypted local cache of the last 14 days of coach conversations
/// and their opened messages. Lives in the iOS Caches directory (excluded from
/// iCloud backups) with `.completeUntilFirstUserAuthentication` file protection,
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
                                                 attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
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
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    /// Saves the full chat list JSON from `/app/api/assistant/chats` and prunes detail files older than 14 days.
    static func saveList(_ data: Data, chats: [ChatSummary], generation: Int? = nil) {
        write(data, to: "list.json", generation: generation)
        prune(keeping: chats)
    }

    /// Loads the cached chat list so the drawer opens in 0 ms, even offline.
    static func loadList() -> [ChatSummary]? {
        struct Response: Decodable { let chats: [ChatSummary]? }
        let url = directory.appending(path: "list.json")
        guard let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Response.self, from: data) else { return nil }
        return decoded.chats
    }

    /// Saves a single chat detail JSON only when its last message falls within the last 14 days.
    static func saveChat(_ data: Data, id: Int, chat: ChatDetail, generation: Int? = nil) {
        let newest = chat.messages.last?.createdAt
        if let newest, !withinWindow(newest) { return }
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

    static func removeChat(id: Int) {
        lock.lock()
        defer { lock.unlock() }
        try? FileManager.default.removeItem(at: directory.appending(path: "chat-\(id).json"))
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

    static func withinWindow(_ serverTimestamp: String?) -> Bool {
        guard let text = serverTimestamp else { return true }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        guard let date = f.date(from: text) else { return true }
        return Date().timeIntervalSince(date) <= Double(keepDays) * 86400
    }

    static func clear() {
        lock.lock()
        defer { lock.unlock() }
        round += 1
        try? FileManager.default.removeItem(at: directory)
    }
}

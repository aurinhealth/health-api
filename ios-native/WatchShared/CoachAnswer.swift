import Foundation

/// The coach's answer on the wrist by 1.2: its first sentence large in the
/// serif, the rest under it. A first sentence too long to read at a glance
/// stays with the rest.
enum CoachAnswer {
    static let longest = 70

    static func split(_ answer: String) -> (lead: String?, rest: String) {
        let text = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        var end = text.endIndex
        var at = text.startIndex
        while at < text.endIndex {
            let next = text.index(after: at)
            // "6.5 km" and "vs. 60" are not a sentence's end; a new line is.
            if text[at] == "\n" { end = at; break }
            if ".!?".contains(text[at]) {
                if next == text.endIndex { break }
                let after = text[next...].drop { $0 == " " }
                if text[next].isWhitespace, after.first.map({ !$0.isLowercase && !$0.isNumber }) ?? true { end = next; break }
            }
            at = next
        }
        let lead = text[..<end].trimmingCharacters(in: .whitespacesAndNewlines)
        guard !lead.isEmpty, lead.count <= longest else { return (nil, text) }
        return (lead, text[end...].trimmingCharacters(in: .whitespacesAndNewlines))
    }
}

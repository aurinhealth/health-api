import Foundation

/// A day of Deník in two lists: what the athlete answers and what the day's
/// data fill in, both in the order of the day.
struct JournalLists {
    let own: [JournalItem]
    let data: [JournalItem]

    /// `asked`: items the data could fill in but were asked on this visit.
    init(_ day: JournalDay, asked: Set<String> = []) {
        let all = day.sections.flatMap(\.items), questions = Self.asks(day).union(asked)
        own = all.filter { $0.auto != true || questions.contains($0.key) }
        data = all.filter { $0.auto == true && !questions.contains($0.key) }
    }

    /// Past days ask what their data left open; today's data still arrive by themselves.
    static func asks(_ day: JournalDay) -> Set<String> {
        guard day.date < day.today else { return [] }
        return Set(day.sections.flatMap(\.items).filter { $0.auto == true && !$0.isAnswered }.map(\.key))
    }

    /// Own questions without an answer.
    var left: Int { own.filter { !$0.isAnswered }.count }

    /// "How was yesterday?", "How was Tuesday?", "Yesterday is done".
    func question(_ day: JournalDay) -> String {
        if day.date >= day.today { return L10n.pick("Jaký je dnešek?", "How is today going?") }
        let yesterday = day.date == ISODay.shift(day.today, -1)
        if left > 0 {
            return yesterday ? L10n.pick("Jaký byl včerejšek?", "How was yesterday?")
                : String(format: L10n.pick("Jaký byl tenhle den?", "How was %@?"), JournalStyle.weekday(day.date))
        }
        return yesterday ? L10n.pick("Včerejšek je hotový", "Yesterday is done")
            : String(format: L10n.pick("Den je hotový", "%@ is done"), Fmt.capitalized(JournalStyle.weekday(day.date)))
    }

    /// "2 drinks, 21:40", "always no"; nil without a value.
    static func value(_ item: JournalItem) -> String? {
        guard item.isAnswered else { return nil }
        let parts = [item.short, item.time.map { ClockText.format($0) }].compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: ", ")
    }

    /// The same with Yes or No when there is no value, and whose answer it is.
    static func dataValue(_ item: JournalItem) -> String {
        let yes = item.answer == 1
        let text = (yes ? value(item) : item.fixed == nil ? nil : item.short) ?? L10n.tr(yes ? "Ano" : "Ne")
        return item.fromData == true || item.fixed != nil ? text : text + ", " + L10n.pick("změněno tebou", "changed by you")
    }
}

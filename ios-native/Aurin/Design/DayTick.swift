import SwiftUI

/// A light tick when the finger on a chart moves on to another day, so the edge
/// of a day is felt without looking at the date. Not when the finger lands on
/// the chart or leaves it.
struct DayTick: ViewModifier {
    /// The day under the finger, nil when no finger is on the chart.
    let day: String?

    func body(content: Content) -> some View {
        content.sensoryFeedback(.selection, trigger: day) { old, new in Self.ticks(from: old, to: new) }
    }

    nonisolated static func ticks(from old: String?, to new: String?) -> Bool {
        guard let old, let new else { return false }
        return old != new
    }
}

extension View {
    func dayTick(_ day: String?) -> some View { modifier(DayTick(day: day)) }
}

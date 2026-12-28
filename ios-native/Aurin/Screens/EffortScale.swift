import SwiftUI

/// How hard a workout was, 1 to 10 (RPE): ten rising bars and the word for the
/// picked number. Nothing is picked until the athlete picks it. One control for
/// every place that asks (approved 28 Dec 2026).
struct EffortScale<Title: View>: View {
    @Binding var value: Int?
    @ViewBuilder let title: Title

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) {
                    title.fixedSize()
                    Spacer(minLength: 12)
                    reading.fixedSize()
                }
                VStack(alignment: .leading, spacing: 4) { title; reading }
            }
            .accessibilityHidden(true)
            GeometryReader { box in
                HStack(alignment: .bottom, spacing: 6) {
                    ForEach(1...10, id: \.self) { step in bar(step) }
                }
                .horizontalScrub({ value = EffortSteps.step(at: $0, width: box.size.width) },
                                 tap: { value = EffortSteps.tapped(value, on: EffortSteps.step(at: $0, width: box.size.width)) })
            }
            .frame(height: EffortSteps.height(10) + 24)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: L10n.tr("Náročnost")))
        .accessibilityValue(Text(verbatim: value.map { "\($0), " + FeedbackSheet.effortWord($0).inSentence } ?? L10n.pick("Bez hodnocení", "Not rated")))
        .accessibilityAdjustableAction { value = EffortSteps.moved(value, up: $0 == .increment) }
        .sensoryFeedback(.selection, trigger: value)
    }

    @ViewBuilder private var reading: some View {
        if let value {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: FeedbackSheet.effortWord(value)).font(Typo.small.weight(.medium)).foregroundStyle(Palette.amber)
                Text(verbatim: String(value)).font(Typo.number(26)).foregroundStyle(Palette.ink)
            }
        } else {
            Text(verbatim: L10n.pick("Klepni a ohodnoť", "Tap to rate")).font(Typo.small).foregroundStyle(Palette.muted)
        }
    }

    private func bar(_ step: Int) -> some View {
        let on = step <= (value ?? 0)
        return VStack(spacing: 8) {
            RoundedRectangle(cornerRadius: 7, style: .continuous)
                .fill(on ? AnyShapeStyle(LinearGradient(colors: [Palette.amberBar.opacity(0.85), Palette.amberBar], startPoint: .top, endPoint: .bottom))
                         : AnyShapeStyle(Palette.track))
                .frame(height: EffortSteps.height(step))
            Text(verbatim: String(step)).font(Typo.caption.weight(step == value ? .bold : .regular)).monospacedDigit()
                .foregroundStyle(step == value ? Palette.ink : Palette.muted)
                .dynamicTypeSize(...DynamicTypeSize.large)
                .frame(height: 16)
        }
        .frame(maxWidth: .infinity)
    }
}

/// The numbers behind the bars.
enum EffortSteps {
    static func height(_ step: Int) -> CGFloat { 26 + CGFloat(step - 1) * 5.5 }

    /// The step under a finger at `x`; past an edge it stays the last one.
    static func step(at x: CGFloat, width: CGFloat) -> Int {
        guard width > 0 else { return 1 }
        return max(1, min(10, Int((x / width * 10).rounded(.down)) + 1))
    }

    /// A tap on the picked step takes the rating back.
    static func tapped(_ value: Int?, on step: Int) -> Int? { value == step ? nil : step }

    /// VoiceOver's swipe: the first one up picks 1, the first one down does nothing.
    static func moved(_ value: Int?, up: Bool) -> Int? {
        guard let value else { return up ? 1 : nil }
        return max(1, min(10, value + (up ? 1 : -1)))
    }
}

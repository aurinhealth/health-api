import SwiftUI

/// A ring of one arc per work set with the weight inside.
struct SetRing: View {
    let sets: Int
    let text: String
    var color: Color = TrainingLook.fill
    var size: CGFloat = 42

    var body: some View {
        let count = max(1, min(sets, 12))
        // Between two arcs an even gap, wider than their round ends.
        let gap: CGFloat = count == 1 ? 0 : 0.055
        ZStack {
            ForEach(0..<count, id: \.self) { i in
                Circle().trim(from: gap / 2, to: 1 / CGFloat(count) - gap / 2)
                    .stroke(color, style: StrokeStyle(lineWidth: size * 0.075, lineCap: count == 1 ? .butt : .round))
                    .rotationEffect(.degrees(Double(i) / Double(count) * 360 - 90))
            }
            Text(verbatim: text).font(.system(size: size * 0.36, weight: .semibold)).monospacedDigit().foregroundStyle(TrainingLook.ink)
                .lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, size * 0.12)
        }
        .padding(size * 0.04)
        .frame(width: size, height: size)
    }
}

/// An exercise in the live workout's row.
struct LiveExercise: Identifiable {
    enum Phase { case done, now, ahead }

    let id: Int
    let name: String
    let sets: Int
    let weight: String
    let phase: Phase
    /// The superset's letter; neighbours with the same one are joined.
    var superset: String? = nil
}

/// Every exercise of the workout in one row under the sets (approved screen
/// training-set): done on the left, the one under way amber, what comes next
/// on the right, a superset joined.
struct LiveExerciseRow<Choices: View>: View {
    typealias Item = LiveExercise

    let items: [Item]
    /// The one whose sets are shown instead of the current one's.
    var open: Int? = nil
    /// A done one: its sets; the current one: back to it.
    let onTap: (Int) -> Void
    /// What a tap on an upcoming one offers.
    @ViewBuilder let menu: (Int) -> Choices
    @ScaledMetric(relativeTo: .caption) private var width: CGFloat = 79
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(items) { item in
                        Group {
                            if item.phase == .ahead {
                                Menu { menu(item.id) } label: { cell(item) }
                            } else {
                                Button { onTap(item.id) } label: { cell(item) }
                            }
                        }
                            .buttonStyle(.plain)
                            .accessibilityLabel(item.name)
                            .accessibilityValue(spoken(item))
                            .accessibilityAddTraits(item.id == open ? .isSelected : [])
                            .id(item.id)
                    }
                }
                .padding(.horizontal, 6)
            }
            .scrollIndicators(.hidden)
            .onAppear { show(reader) }
            .onChange(of: items.first { $0.phase == .now }?.id) { _, _ in withMotion(.snappy) { show(reader) } }
        }
        .padding(.vertical, 8)
        .background(TrainingLook.card, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
        // Larger letters would leave a cell no room for a whole word.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private func show(_ reader: ScrollViewProxy) {
        guard let now = items.first(where: { $0.phase == .now }) else { return }
        reader.scrollTo(now.id, anchor: .center)
    }

    private func cell(_ item: Item) -> some View {
        VStack(spacing: 4) {
            if item.phase == .done {
                Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).foregroundStyle(TrainingLook.onPicked)
                    .frame(width: 42, height: 42).background(TrainingLook.picked, in: Circle())
            } else {
                SetRing(sets: item.sets, text: item.weight, color: item.phase == .now ? TrainingLook.currentRing : TrainingLook.fill)
            }
            Text(verbatim: item.name).font(.caption.weight(.semibold)).multilineTextAlignment(.center)
                // Always equally high: a superset's two cells end level. The largest text: room for the whole name.
                .lineLimit(textSize.isAccessibilitySize ? 4 : 2, reservesSpace: true)
                .foregroundStyle(item.phase == .now ? TrainingLook.onCurrent : item.phase == .done ? TrainingLook.muted : TrainingLook.ink)
        }
        .padding(.horizontal, 3).padding(.top, 3).padding(.bottom, 4)
        .frame(width: width).frame(minHeight: 80, alignment: .top)
        .background { back(item) }
        .overlay {
            if item.id == open { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(TrainingLook.fill, lineWidth: 1.5) }
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private func back(_ item: Item) -> some View {
        if item.phase == .now {
            RoundedRectangle(cornerRadius: 18, style: .continuous).fill(TrainingLook.current)
        } else if let letter = item.superset, let at = items.firstIndex(where: { $0.id == item.id }) {
            let before = at > 0 && items[at - 1].superset == letter, after = items[safe: at + 1]?.superset == letter
            UnevenRoundedRectangle(topLeadingRadius: before ? 0 : 18, bottomLeadingRadius: before ? 0 : 18,
                                   bottomTrailingRadius: after ? 0 : 18, topTrailingRadius: after ? 0 : 18, style: .continuous)
                .fill(TrainingLook.superset)
        }
    }

    private func spoken(_ item: Item) -> String {
        let sets = L10n.plural("%lld sérií", item.sets) + (item.superset.map { ", " + L10n.f("Supersérie %@", $0) } ?? "")
        switch item.phase {
        case .done: return sets + ", " + L10n.pick("hotovo", "done")
        case .now: return sets + ", " + L10n.pick("právě teď", "now")
        case .ahead: return sets + ", " + L10n.pick("čeká", "upcoming")
        }
    }
}

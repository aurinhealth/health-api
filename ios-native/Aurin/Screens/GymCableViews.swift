import SwiftUI

/// "Cable 1:1 ⌄" at the top of a cable exercise's card: the menu picks Full
/// weight, Half weight or Not sure for all of today's sets (GymCable).
struct LiveCableChip: View {
    let ratio: Double?
    /// "Sets the cable for every exercise at Other gym. …" or "Cable crunch at Other gym."
    let header: String
    let pick: (Double?) -> Void

    var body: some View {
        Menu {
            Section(header) {
                Picker(selection: Binding(get: { ratio ?? 0 }, set: { pick($0 == 0 ? nil : $0) })) {
                    Text(verbatim: L10n.tr("Plná váha 1:1")).tag(1.0)
                    Text(verbatim: L10n.tr("Poloviční váha 2:1")).tag(2.0)
                    Text(verbatim: L10n.tr("Nevím")).tag(0.0)
                } label: { EmptyView() }
                .pickerStyle(.inline)
            }
        } label: {
            HStack(spacing: 4) {
                Text(verbatim: ratio.map { L10n.f("Kladka %@", GymCable.text($0)) } ?? L10n.tr("Poměr kladky"))
                Image(systemName: "chevron.down").font(.caption2.weight(.semibold))
            }
            .font(Typo.caption.weight(.medium)).foregroundStyle(Palette.secondary)
            .padding(.horizontal, 12).frame(minHeight: 32)
            .overlay { Capsule().stroke(Palette.hairline, lineWidth: 1) }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(ratio.map { L10n.f("Kladka %@", GymCable.text($0)) } ?? L10n.tr("Poměr kladky"))
    }
}

/// Above the table when the last session has no ratio and today's is known:
/// "Last time you did 65 kg. Which cable was that on?"
struct CableLastTimeCard: View {
    let kg: String
    let answer: (Double?) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: L10n.f("Minule jsi dal %@. Na jaké kladce to bylo?", kg))
                .font(Typo.caption).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                button(L10n.tr("Nevím"), nil)
                button(L10n.tr("Plná váha"), 1)
                button(L10n.tr("Poloviční váha"), 2)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func button(_ title: String, _ ratio: Double?) -> some View {
        Button { answer(ratio) } label: {
            Text(verbatim: title).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity, minHeight: 44)
                .overlay { Capsule().stroke(Palette.ink.opacity(0.18), lineWidth: 1) }
        }
        .buttonStyle(.plain)
    }
}

/// Under the table when today's plan came from the other cable:
/// "Converted from last time (2:1). Tap if last time was wrong."
struct CableConvertedRow: View {
    let from: Double
    let fix: (Double?) -> Void

    var body: some View {
        Menu {
            Section(L10n.tr("Na jaké kladce to minule bylo?")) {
                Button(L10n.tr("Plná váha 1:1")) { fix(1) }
                Button(L10n.tr("Poloviční váha 2:1")) { fix(2) }
                Button(L10n.tr("Nevím")) { fix(nil) }
            }
        } label: {
            Text(verbatim: L10n.f("Převedeno z minula (%@). Klepni, pokud minule bylo jinak.", GymCable.text(from)))
                .font(Typo.small).foregroundStyle(Palette.muted).multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .padding(.horizontal, 8)
    }
}

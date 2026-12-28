import SwiftUI

// The FTP test of a ride plan's first week needs an hour, and none of the
// plan's days has it (approved goals): how much is missing, more time on that
// day or another day for it. The server leaves the test out of such a week.

struct TestRoomCard: View {
    let room: PlanPreview.TestRoom
    var busy = false
    var addTime: () -> Void = {}
    var otherDay: () -> Void = {}

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                Image(systemName: SportDisc.symbol("ride")).scaledFont(20, weight: .medium).foregroundStyle(SportDisc.color("ride")).accessibilityHidden(true)
                Text(verbatim: L10n.tr("Test FTP")).font(.body.weight(.semibold)).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Text(verbatim: FreeTime.weekdayNames[room.day]).font(Typo.body).foregroundStyle(Palette.muted)
            }
            .accessibilityElement(children: .combine)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                TimeText(minutes: room.missing, size: 60)
                Text(verbatim: L10n.tr("navíc")).font(Typo.number(32)).foregroundStyle(Palette.ink)
            }
            .lineLimit(1).minimumScaleFactor(0.6)
            .padding(.vertical, 10)
            .accessibilityElement(children: .combine)
            HStack(spacing: 4) {
                ForEach(0..<4, id: \.self) { i in
                    Capsule().fill(room.filled(i) ? Color(light: 0xDFA152, dark: 0xDFA152) : Palette.ink.opacity(0.1)).frame(height: 15)
                }
            }
            .padding(.bottom, 8)
            .accessibilityHidden(true)
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: L10n.f("%@ k dispozici", Fmt.duration(room.minutes)))
                Spacer(minLength: 8)
                Text(verbatim: L10n.f("je potřeba %@", Fmt.duration(room.needed))).multilineTextAlignment(.trailing)
            }
            .font(Typo.body).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .combine)
            text("Tahle jízda změří výkon, který dokážeš udržet. Aurin podle něj nastaví intenzitu tréninků na kole.")
            if room.room {
                PrimaryButton(title: L10n.f("Přidat čas %@", Fmt.onWeekday(FreeTime.day(room.day))), busy: busy, action: addTime).disabled(busy)
            } else {
                text("V kalendáři ti zbývá méně než hodina.")
            }
            if !room.days.isEmpty {
                Button(action: otherDay) {
                    Text(verbatim: L10n.tr("Vybrat jiný den")).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 50).contentShape(Rectangle())
                }
                .buttonStyle(.plain).disabled(busy).padding(.top, 3)
            }
        }
        .padding(.horizontal, 18).padding(.top, 20).padding(.bottom, 12)
        .cardSurface(cornerRadius: 24)
        .padding(.top, 6)
    }

    private func text(_ key: String) -> some View {
        Text(verbatim: L10n.tr(key)).font(.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true).padding(.vertical, 18)
    }
}

/// The other days an hour for the test fits on.
struct TestDaySheet: View {
    @Environment(\.dismiss) private var dismiss
    let room: PlanPreview.TestRoom
    let choose: (PlanPreview.TestRoom.Day) -> Void

    var body: some View {
        SheetFrame(title: "Vybrat jiný den") {
            VStack(alignment: .leading, spacing: 16) {
                Text(verbatim: L10n.tr("Test FTP potřebuje hodinu. Ostatní dny zůstanou, jak je máš.")).font(Typo.body).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                SettingsGroup {
                    ForEach(Array(room.days.enumerated()), id: \.element.day) { i, day in
                        if i > 0 { SettingsDivider() }
                        Button { dismiss(); choose(day) } label: {
                            SettingsRow(title: FreeTime.weekdayNames[day.day], subtitle: Self.now(day),
                                        value: L10n.f("Nastavit %@", Fmt.duration(room.needed)), chevron: false)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .glassSheetBackground()
    }

    /// "Now 45 min", "Rest day"; nothing for a day without a set time.
    static func now(_ day: PlanPreview.TestRoom.Day) -> String? {
        day.minutes.map { $0 == 0 ? L10n.tr("Den volna") : L10n.f("Teď %@", Fmt.duration($0)) }
    }
}

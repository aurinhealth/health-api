import SwiftUI

// The pieces of Deník approved on 23 December 2026 (`journal`, `journal-widget`):
// a colour picture for each habit, No and Yes always in one place, and the week
// with a ring for each day.

/// A habit's picture (Resources/Journal, in the style of the food pictures);
/// a habit without one keeps its symbol on its category's soft circle.
struct JournalPicture: View {
    let item: JournalItem

    private static let pictures: [String: String] = [
        "morning_light": "journal-morning-light", "nap": "journal-nap", "evening_training": "journal-training", "workout": "journal-training",
        "late_meal": "journal-late-dinner", "sauna": "journal-sauna", "stretching": "journal-stretching", "phone_in_bed": "journal-phone-in-bed",
        "regular_bedtime": "journal-bedtime", "late_caffeine": "journal-late-coffee", "caffeine": "journal-coffee", "coffee_cups": "journal-coffee",
        "alcohol": "journal-red-wine", "herbal_tea": "drink-green-tea", "little_water": "drink-water", "dairy": "drink-milk"
    ]

    var body: some View {
        Group {
            if let name = Self.pictures[item.key], let image = Self.image(name) {
                Image(uiImage: image).resizable().scaledToFit()
            } else {
                JournalIcon(symbol: item.icon, color: JournalStyle.color(item.category), size: 38)
            }
        }
        .frame(width: 40, height: 40)
        .accessibilityHidden(true)
    }

    @MainActor private static let cache = NSCache<NSString, UIImage>()

    @MainActor static func image(_ name: String) -> UIImage? {
        if let kept = cache.object(forKey: name as NSString) { return kept }
        guard let url = Bundle.main.url(forResource: name, withExtension: "webp"),
              let image = UIImage(contentsOfFile: url.path) else { return nil }
        cache.setObject(image, forKey: name as NSString)
        return image
    }
}

/// No and Yes side by side; the chosen half is filled.
struct JournalPick: View {
    let name: String
    let chosen: Int?
    let choose: (Int) -> Void

    var body: some View {
        HStack(spacing: 2) {
            half(0, symbol: "xmark", label: "Ne")
            half(1, symbol: "checkmark", label: "Ano")
        }
        .padding(2)
        .background(Palette.ink.opacity(0.07), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
    }

    private func half(_ value: Int, symbol: String, label: String) -> some View {
        let on = chosen == value
        let fill = value == 1 ? Color(light: 0x18805D, dark: 0x18805D) : Color(light: 0x565A55, dark: 0xD9D9D4)
        let mark = value == 1 ? Color.white : Color(light: 0xFFFFFF, dark: 0x20231F)
        return Button { withMotion(.snappy(duration: 0.2)) { choose(value) } } label: {
            Image(systemName: symbol).scaledFont(14, weight: .bold, cap: .denseCap)
                .foregroundStyle(on ? mark : Palette.muted)
                .frame(width: 46, height: 44)
                .background { if on { RoundedRectangle(cornerRadius: 13, style: .continuous).fill(fill) } }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name + ", " + L10n.tr(label))
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// The answer the day's data filled in, or the athlete's own in its place.
struct JournalDataMark: View {
    let yes: Bool

    var body: some View {
        Image(systemName: yes ? "checkmark" : "xmark").scaledFont(13, weight: .bold, cap: .denseCap)
            .foregroundStyle(yes ? Palette.green : Palette.muted)
            .frame(width: 34, height: 34)
            .background(yes ? Palette.Data.good.opacity(0.17) : Palette.ink.opacity(0.09), in: Circle())
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
    }
}

/// Monday to Sunday with the state of each day; `choose` makes the days buttons.
struct JournalWeek: View {
    let days: [JournalWeekDay]
    var chosen: String? = nil
    var choose: ((String) -> Void)? = nil

    var body: some View {
        HStack(spacing: 2) {
            ForEach(days) { d in
                if let choose {
                    Button { choose(d.date) } label: { day(d) }
                        .buttonStyle(.plain)
                        .disabled(d.state == "future")
                        .accessibilityLabel(Fmt.dayMonth(d.date))
                        .accessibilityValue(Self.spokenState(d.state))
                        .accessibilityAddTraits(d.date == chosen ? .isSelected : [])
                } else {
                    day(d)
                }
            }
        }
    }

    private func day(_ d: JournalWeekDay) -> some View {
        let future = d.state == "future"
        return VStack(spacing: 5) {
            Text(verbatim: Fmt.weekdayBrief(d.date)).scaledFont(13, cap: .denseCap).foregroundStyle(Palette.muted)
            Text(verbatim: String(Int(d.date.suffix(2)) ?? 0)).scaledFont(15, weight: future ? .regular : .semibold, cap: .denseCap)
                .foregroundStyle(future ? Palette.muted : Palette.ink)
            ring(d.state)
        }
        .lineLimit(1).minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(d.date == chosen ? Palette.ink.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .contentShape(Rectangle())
    }

    /// Done: a green ✓; open items: an amber ring with a dot in it (told
    /// apart by its shape too, redesign review 17); nothing yet: a faint ring.
    @ViewBuilder private func ring(_ state: String) -> some View {
        switch state {
        case "done":
            Image(systemName: "checkmark").scaledFont(11, weight: .bold, cap: .denseCap).foregroundStyle(Palette.green)
                .frame(width: 26, height: 26).background(Palette.Data.good.opacity(0.18), in: Circle())
        case "partial":
            Circle().strokeBorder(Palette.Data.load, lineWidth: 2)
                .overlay { Circle().fill(Palette.Data.load).frame(width: 8, height: 8) }
                .frame(width: 26, height: 26)
        case "future":
            Circle().strokeBorder(Palette.ink.opacity(0.12), lineWidth: 1).frame(width: 26, height: 26)
        default:
            Circle().strokeBorder(Palette.ink.opacity(0.24), lineWidth: 2).frame(width: 26, height: 26)
        }
    }

    /// The day's state in words, not only its colour (redesign review 17).
    static func spokenState(_ state: String) -> String {
        switch state {
        case "done": L10n.tr("Hotovo")
        case "partial": L10n.tr("Rozpracováno")
        case "future": ""
        default: L10n.tr("Nevyplněno")
        }
    }
}

/// Deník on Zdraví: whether yesterday still waits, how much of it, and the week.
struct JournalWidgetFace: View {
    /// Open items of yesterday, 0 when nothing waits.
    let open: Int
    /// The day's week and whether all of it is answered; nil until loaded.
    let day: JournalDay?
    let fill: () -> Void

    private var title: String {
        if open > 0 { return L10n.tr("Včerejšek čeká") }
        if let day, day.total > 0, day.answered >= day.total, day.date < day.today { return L10n.pick("Včerejšek je hotový", "Yesterday is done") }
        return L10n.tr("Zapsat dnešek")
    }

    var body: some View {
        Card {
            WidgetHeader(title: "Deník", color: Palette.Data.good)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) {
                    words.fixedSize()
                    Spacer(minLength: 0)
                    button
                }
                VStack(alignment: .leading, spacing: 12) { words; button }
            }
            if let day { JournalWeek(days: day.week).padding(.horizontal, -6).accessibilityHidden(true) }
        }
        .contentShape(Rectangle())
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: title).font(Typo.number(28)).kerning(-0.3).foregroundStyle(Palette.ink)
            Text(verbatim: open > 0 ? JournalHealthCard.questions(open) : L10n.pick("Dnešek zapiš, až budeš chtít", "Log today when you’re ready"))
                .scaledFont(14).foregroundStyle(Palette.muted)
        }
        .accessibilityElement(children: .combine)
        // Without "Doplnit" the whole card opens the journal.
        .accessibilityAddTraits(open > 0 ? [] : .isButton)
    }

    @ViewBuilder private var button: some View {
        if open > 0 {
            Button(action: fill) {
                Text("Doplnit").scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(Palette.onButton)
                    .padding(.horizontal, 18).frame(minHeight: 44).background(Palette.button, in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }
}

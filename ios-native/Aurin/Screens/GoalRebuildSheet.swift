import SwiftUI

/// After a changed main goal or race in Goals (adaptive plans point 1, Petr
/// 2026-12-09): the sessions ahead were planned for the goal before, so the
/// sheet offers to plan the rest of this week and the next one again. Nothing
/// changes without "Přestavět"; done workouts stay.
struct GoalRebuild: Identifiable, Equatable {
    let id = UUID()
    /// "Your goal is now Chicago Marathon on 10 Oct 2027."
    let goal: String
    /// Planned sessions from today to Sunday, and in the next week.
    let thisWeek: Int
    let nextWeek: Int
    /// The goal before was a race in its taper week: the easing goes too.
    let taper: Bool

    static func == (a: GoalRebuild, b: GoalRebuild) -> Bool { a.id == b.id }

    /// The main goal changed, or the race's sport, day or distance.
    static func changed(from old: JSONObject, to new: JSONObject) -> Bool {
        if old["goalType"]?.string != new["goalType"]?.string { return true }
        guard new["goalType"]?.string == "race" else { return false }
        return ["eventSport", "eventDate", "eventKm"].contains { old[$0] != new[$0] }
    }

    /// The sheet for the saved goal, or nil when nothing is planned ahead.
    static func offer(from old: JSONObject, to new: JSONObject, calendar: [String: CalendarDay], today: String, monday: String) -> GoalRebuild? {
        guard changed(from: old, to: new) else { return nil }
        let planned = { (from: String, to: String) in
            ISODay.range(from, to).reduce(0) { $0 + (calendar[$1]?.activities.filter { $0.status == "planned" }.count ?? 0) }
        }
        let thisWeek = planned(today, ISODay.shift(monday, 6)), nextWeek = planned(ISODay.shift(monday, 7), ISODay.shift(monday, 13))
        guard thisWeek + nextWeek > 0 else { return nil }
        let wasRace = old["goalType"]?.string == "race", day = old["eventDate"]?.string ?? ""
        let taper = wasRace && day >= today && day <= ISODay.shift(today, 7)
            && (new["goalType"]?.string != "race" || new["eventDate"]?.string != day)
        return GoalRebuild(goal: sentence(new), thisWeek: thisWeek, nextWeek: nextWeek, taper: taper)
    }

    static func sentence(_ profile: JSONObject) -> String {
        let type = profile["goalType"]?.string ?? ""
        if type == "race", let day = profile["eventDate"]?.string, !day.isEmpty {
            let name = profile["eventName"]?.string?.trimmingCharacters(in: .whitespaces) ?? ""
            // A race without a name has its own sentence ("a race on …").
            if name.isEmpty { return L10n.f("Tvůj cíl je teď závod %@.", Fmt.dayMonthYearShort(day)) }
            return L10n.f("Tvůj cíl je teď %@ %@.", name, Fmt.dayMonthYearShort(day))
        }
        // Whole sentences, so the goal reads in lower case and with "to" in English.
        switch type {
        case "lose": return L10n.tr("Tvůj cíl je teď zhubnout.")
        case "muscle": return L10n.tr("Tvůj cíl je teď síla a svaly.")
        default: return L10n.tr("Tvůj cíl je teď zlepšit kondici.")
        }
    }
}

struct GoalRebuildSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let offer: GoalRebuild
    @State private var working = false
    @State private var failed = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Přestavět tento a příští týden?")
                    .font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: offer.goal + " " + L10n.tr("Tréninky před tebou byly naplánované pro předchozí cíl."))
                    .font(Typo.body).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 10)
                VStack(spacing: 0) {
                    if offer.thisWeek > 0 {
                        let left = L10n.plural("zbývá %lld tréninků", offer.thisWeek)
                        row(L10n.tr("Tento týden"), offer.taper ? L10n.f("%@, nahradí tvůj taper", left) : left)
                    }
                    if offer.thisWeek > 0, offer.nextWeek > 0 { Rectangle().fill(Palette.hairline).frame(height: 1).padding(.leading, 16) }
                    if offer.nextWeek > 0 { row(L10n.tr("Příští týden"), L10n.plural("%lld tréninků v týdnu", offer.nextWeek)) }
                }
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .padding(.top, 16)
                Text("Hotové tréninky zůstanou. Naplánované se postaví znovu, i s tvými úpravami.")
                    .font(Typo.caption).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 10)
                if failed {
                    Text("Přestavění se nepovedlo. Zkus to znovu.").font(Typo.small).foregroundStyle(Palette.rust)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 10)
                }
                Button { Task { await rebuild() } } label: {
                    Text(verbatim: L10n.tr(working ? "Přestavuji…" : "Přestavět"))
                        .font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                        .frame(maxWidth: .infinity).frame(height: 50)
                        .background(Palette.button, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(working || model.demo)
                .padding(.top, 18)
                Button { dismiss() } label: {
                    Text("Nechat, jak je")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity).frame(height: 50)
                        .background(Palette.track, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(working)
                .padding(.top, 10)
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
        .interactiveDismissDisabled(working)
    }

    private func row(_ title: String, _ value: String) -> some View {
        HStack(spacing: 12) {
            Text(verbatim: title).font(Typo.body).foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            Text(verbatim: value).font(Typo.body).foregroundStyle(Palette.muted).multilineTextAlignment(.trailing)
        }
        .padding(.horizontal, 16).frame(minHeight: 48)
    }

    /// The same planning as Generate in Week plan, from today to the end of next week.
    private func rebuild() async {
        working = true
        failed = false
        let monday = WeekPlanView.monday(), today = APIClient.localToday()
        let result = await WeekPlanGenerator.replan(model, weeks: [monday, ISODay.shift(monday, 7)], today: today, calendar: model.calendar)
        await model.loadCalendar(from: today, to: ISODay.shift(monday, 13), force: true)
        await model.refreshTraining()
        working = false
        if result.ok { dismiss() } else { failed = true }
    }
}

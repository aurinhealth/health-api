import Combine
import SwiftUI
import UIKit

// The recovery tip on Today after a training day (GET /app/api/today →
// recovery, src/recovery-today.js): one thing to do, shown inside the coach's
// card, under Regenerace (recoveryTime, src/recovery-time.js): when hard
// training is fine again, with its own page of what makes it take that long. The stretch opens its routine (moves with a hold or reps, tick
// circles, a timer); a finished routine and a ticked sauna are saved into the
// day's plan as done (POST /app/api/recovery). A long press marks it done or
// asks to see it less ("Doporučovat méně", POST /app/api/coach/pick/less).

/// The tip rows under the coach's sentence; nothing on a day without recovery or on an earlier day.
struct RecoveryTipRows: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dayPage) private var page
    let today: TodaySnapshot

    @AppStorage("gym.cooldown.completed") private var cooldownDate = ""
    @State private var routineItem: RecoveryToday.Item?
    @State private var savingSauna = false
    @State private var error: String?

    static func hasTip(_ today: TodaySnapshot, selectedDate: String?) -> Bool {
        selectedDate == nil && (shownTime(today) != nil || !shownItems(today).isEmpty)
    }

    /// Today's stretch after a ride, run or swim is a row of the day's timeline
    /// (SportRoutines.swift), so it is not offered twice.
    static func shownItems(_ today: TodaySnapshot) -> [RecoveryToday.Item] {
        (today.recovery?.items ?? []).filter { item in
            !(item.kind == "stretch" && item.sport.flatMap { today.sportRoutines?[$0]?.stretching } != nil)
        }
    }

    /// Regenerace's row, unless hard training is fine already (RecoveryTime.readyNow)
    /// or the card at the top shows it beside the readiness (ReadinessHero).
    static func shownTime(_ today: TodaySnapshot) -> RecoveryTime? {
        guard today.readiness.score == nil else { return nil }
        return today.recoveryTime.flatMap { RecoveryTime.readyNow($0, zone: today.readiness.zone) ? nil : $0 }
    }

    var body: some View {
        if Self.hasTip(today, selectedDate: page.map(\.selectedDate) ?? model.selectedDate) {
            let items = Self.shownItems(today).filter { !($0.kind == "stretch" && $0.sport == "gym" && cooldownDate == today.date) }
            VStack(alignment: .leading, spacing: 0) {
                // Regenerace first: when hard training is fine again.
                if let time = Self.shownTime(today) {
                    RouteButton(route: .recoveryTime, bare: true) { RecoveryTimeRow(time: time, today: today.date, zone: today.readiness.zone) }
                        .buttonStyle(.plain)
                    if !items.isEmpty { Divider().overlay(Palette.hairline) }
                }
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { Divider().overlay(Palette.hairline) }
                    row(item)
                        .contextMenu { menu(item) }
                }
                if let pick = today.recovery?.suggestion, !pick.automatic, !items.isEmpty {
                    NavigationLink { MobilitySetup() } label: {
                        Label(L10n.pick("Mobilita", "Mobility") + ", " + String(pick.minutes) + "\u{00A0}min", systemImage: "figure.flexibility")
                            .font(Typo.small).padding(.vertical, 10)
                    }
                }
                if let error {
                    Text(error).font(Typo.caption).foregroundStyle(Palette.red)
                }
            }
            .navigationDestination(item: $routineItem) { item in
                RecoveryRoutineView(item: item, date: today.date, mobilityArea: today.recovery?.suggestion?.automatic == true ? today.recovery?.suggestion?.area : nil, automatic: today.recovery?.suggestion?.automatic == true)
            }
        }
    }

    @ViewBuilder
    private func menu(_ item: RecoveryToday.Item) -> some View {
        if item.kind == "mobility" && item.savedId == nil {
            Button(L10n.pick("Dnes vynechat", "Skip today")) {
                Task {
                    guard !model.demo else { return }
                    do {
                        try await model.api.skipMobility(date: today.date)
                        await model.refresh()
                    } catch { self.error = error.localizedDescription }
                }
            }
        }
        if item.kind != "mobility" && !item.isDone {
            Button { Task { await markDone(item) } } label: { Label("Hotovo", systemImage: "checkmark.circle") }
        }
        if item.kind != "mobility" { Button { Task { await recommendLess(item) } } label: { Label("Doporučovat méně", systemImage: "minus.circle") } }
    }

    private func markDone(_ item: RecoveryToday.Item) async {
        guard !model.demo else { return }
        do {
            try await model.api.saveRecoveryDone(date: today.date, kind: item.kind, sport: item.sport, focus: item.focus)
            error = nil
            await model.refresh()
        } catch { self.error = error.localizedDescription }
    }

    private func recommendLess(_ item: RecoveryToday.Item) async {
        guard !model.demo else { return }
        do {
            try await model.api.recommendLess(kind: item.kind, less: true)
            error = nil
            await model.refresh()
        } catch { self.error = error.localizedDescription }
    }

    @ViewBuilder
    private func row(_ item: RecoveryToday.Item) -> some View {
        switch item.kind {
        case "stretch", "mobility":
            Button { routineItem = item } label: { line(item, trailing: AnyView(startOrCheck(item))) }
                .buttonStyle(.plain)
        case "sauna":
            Button {
                Task { await saveSauna(item) }
            } label: {
                line(item, trailing: AnyView(tickCircle(item.isDone, busy: savingSauna)))
            }
            .buttonStyle(.plain)
            .disabled(savingSauna || model.demo || (item.isDone && item.savedId == nil))
            .accessibilityValue(item.isDone ? L10n.tr("Hotovo") : "")
            .accessibilityHint(item.isDone ? L10n.tr("Vrátit") : L10n.tr("Označit jako hotové"))
        default:
            line(item, trailing: AnyView(EmptyView()))
        }
    }

    private func line(_ item: RecoveryToday.Item, trailing: AnyView) -> some View {
        HStack(spacing: 14) {
            RecoveryIcon(kind: item.kind)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: item.title).font(Typo.bodyStrong).foregroundStyle(item.isDone ? Palette.muted : Palette.ink)
                if let detail = item.detail {
                    Text(verbatim: detail).font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
            trailing
        }
        .padding(.vertical, 11)
        .contentShape(Rectangle())
    }

    /// Stretching starts like a workout: Today's one ink Start (602 point 16).
    @ViewBuilder
    private func startOrCheck(_ item: RecoveryToday.Item) -> some View {
        if item.isDone {
            Image(systemName: "checkmark").font(.footnote.weight(.bold)).foregroundStyle(Palette.green)
                .accessibilityLabel("Hotovo")
        } else {
            Text("Začít").font(.footnote.weight(.semibold)).foregroundStyle(Palette.onButton).lineLimit(1).fixedSize()
                .padding(.horizontal, 14).frame(height: 30)
                .background(Palette.button, in: Capsule())
        }
    }

    private func tickCircle(_ done: Bool, busy: Bool) -> some View {
        ZStack {
            if busy {
                ProgressView()
            } else if done {
                Circle().fill(Palette.green)
                Image(systemName: "checkmark").scaledFont(12, weight: .bold).foregroundStyle(Palette.onAccent)
            } else {
                Circle().stroke(Palette.faint, lineWidth: 1.5)
            }
        }
        .frame(width: 26, height: 26)
    }

    /// Ticks the sauna off, or takes back a tick made by mistake.
    private func saveSauna(_ item: RecoveryToday.Item) async {
        guard !model.demo else { return }
        savingSauna = true
        defer { savingSauna = false }
        do {
            if item.isDone {
                guard let id = item.savedId else { return }
                try await model.api.deleteRecovery(id: id)
            } else {
                try await model.api.saveRecoveryDone(date: today.date, kind: "sauna", sport: nil, focus: nil)
            }
            error = nil
            await model.refresh()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// The round icon of a recovery row: stretch green, sauna amber, bed indigo.
struct RecoveryIcon: View {
    let kind: String

    var body: some View {
        Image(systemName: symbol)
            .scaledFont(15, weight: .semibold, cap: .denseCap)
            .foregroundStyle(color)
            .frame(width: 38, height: 38)
            .background(color.opacity(0.16), in: Circle())
            .accessibilityHidden(true)
    }

    private var symbol: String {
        switch kind {
        case "stretch", "mobility": return "figure.flexibility"
        case "sauna": return "flame.fill"
        case "bedtime": return "bed.double.fill"
        default: return "leaf.fill"
        }
    }

    private var color: Color {
        switch kind {
        case "stretch", "mobility": return Palette.green
        case "sauna": return Palette.amber
        case "bedtime": return Palette.indigo
        default: return Palette.green
        }
    }
}

/// Today's stretch opened from the push after a ride, run or swim (StretchPush):
/// the countdown of the timeline's row, as its Start opens it. Today is read
/// first when it does not have the workout yet; without a stretch left it goes back.
struct TodayStretchView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let sport: String
    @AppStorage(SportRoutineLog.key) private var log = ""
    /// Kept once found, so its last move does not take the page away.
    @State private var row: SportRoutine?
    @State private var skip: Set<String> = []

    /// The sport's last done workout with a stretching still open.
    static func row(in today: TodaySnapshot?, sport: String, date: String, log: String) -> SportRoutine? {
        guard let today, today.date == date else { return nil }
        return SportRoutine.stretching(in: today).last { $0.sport == sport && ![.done, .skipped].contains($0.state(log)) }
    }

    var body: some View {
        Group {
            if let row {
                StretchTimerView(stretching: row.routine, kind: .stretching, onItemDone: { log = SportRoutineLog.adding($0, to: row, in: log) }, skip: skip)
                    .toolbar(.hidden, for: .navigationBar, .tabBar)
            } else {
                DetailScreen(glow: Palette.Glow.today) { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
            }
        }
        .task {
            guard row == nil else { return }
            let date = AppModel.localDate(Date())
            if found(date) { return }
            // Another day chosen on Today: back to today first (it loads it too).
            if model.selectedDate != nil { await model.showToday() } else { await model.refresh() }
            guard !Task.isCancelled else { return }
            if !found(date) { dismiss() }
        }
    }

    private func found(_ date: String) -> Bool {
        guard let open = Self.row(in: model.today, sport: sport, date: date, log: log) else { return false }
        skip = open.done(log)
        row = open
        return true
    }
}

/// The stretching routine: the moves with their hold or reps, a circle to
/// tick each, and "Spustit s časovačem" (one countdown per move). Ticking the
/// last move saves the routine into the day's plan as done.
struct RecoveryRoutineView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let item: RecoveryToday.Item
    let date: String

    var mobilityArea: String? = nil
    var automatic = false
    @State private var token = UUID().uuidString
    @State private var guide: RecoveryToday.Exercise?
    @State private var ticked: Set<String> = []
    @State private var saving = false
    @State private var saved = false
    @State private var error: String?
    // The timer: the move it is on, the seconds left, paused or running.
    @State private var timerOn = false
    @State private var current = 0
    @State private var remaining = 0
    @State private var paused = false
    /// When the move ends: the countdown is worked out from it, so it keeps
    /// time while the app is in the background too (nil while paused).
    @State private var endsAt: Date?

    private let clock = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    private var exercises: [RecoveryToday.Exercise] { item.routine?.items ?? [] }

    var body: some View {
        DetailScreen(glow: Palette.Glow.today, title: item.routine?.title ?? item.title) {
            VStack(alignment: .leading, spacing: 0) {
                SectionLabel(text: "Regenerace dnes").padding(.top, 24)
                Text(verbatim: item.routine?.title ?? item.title)
                    .font(Typo.heading(32, relativeTo: .title)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 10)
                Text(verbatim: subtitle).font(Typo.small).foregroundStyle(Palette.muted).padding(.top, 6)

                if timerOn, current < exercises.count {
                    timerCard(exercises[current]).padding(.top, 22)
                }

                VStack(spacing: 0) {
                    ForEach(Array(exercises.enumerated()), id: \.element.id) { index, exercise in
                        if index > 0 { Divider().overlay(Palette.hairline) }
                        HStack {
                            exerciseRow(exercise, active: timerOn && index == current)
                            if exercise.steps?.isEmpty == false || exercise.cue != nil {
                                ExerciseInfoButton(name: exercise.name) { showGuide(exercise) }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .cardSurface(cornerRadius: 22)
                .shadow(color: .black.opacity(0.04), radius: 1, y: 1)
                .padding(.top, 22)

                if saved {
                    Label("Uloženo do plánu dne", systemImage: "checkmark.circle.fill")
                        .font(Typo.bodyStrong).foregroundStyle(Palette.green)
                        .padding(.top, 22)
                    SecondaryButton(title: "Zpět na Dnes", systemImage: "chevron.left") { dismiss() }
                        .padding(.top, 12)
                } else if !timerOn {
                    PrimaryButton(title: "Spustit s časovačem", systemImage: "timer") { startTimer() }
                        .disabled(exercises.isEmpty || saving)
                        .padding(.top, 22)
                }
                if let error {
                    Text(error).font(Typo.small).foregroundStyle(Palette.red).padding(.top, 12)
                }
            }
        }
        .sheet(item: $guide) { move in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(verbatim: move.name).font(.title2.bold())
                    Text(verbatim: move.dose ?? "").foregroundStyle(Palette.green)
                    let photos = (move.photos ?? []).compactMap { URL(string: $0) }
                    if !photos.isEmpty { ExercisePhotos(urls: photos, labeled: false) }
                    ForEach(Array((move.steps ?? []).enumerated()), id: \.offset) { number, step in
                        Text(verbatim: "\(number + 1). \(step)").fixedSize(horizontal: false, vertical: true)
                    }
                    if let cue = move.cue, !(move.steps ?? []).contains(cue) { Text(verbatim: cue).font(.callout) }
                    if let video = move.video { YouTubePlayer(id: video).aspectRatio(16 / 9, contentMode: .fit) }
                    Text("Pohyb dělej v klidu a bez bolesti, má táhnout, ne bolet.").font(.footnote)
                }.padding(24)
            }.presentationDragIndicator(.visible)
        }
        .onReceive(clock) { _ in tick() }
        .onChange(of: timerOn) { _, on in if on { ScreenAwake.hold("recovery", watchMaySleep: false) } else { ScreenAwake.release("recovery") } }
        .onDisappear { ScreenAwake.release("recovery") }
        .sensoryFeedback(.success, trigger: ticked.count)
        .onAppear { if item.isDone { saved = true; ticked = Set(exercises.map { $0.key }) } }
    }

    private var subtitle: String {
        let minutes = item.routine?.minutes.map { "\($0) min" }
        let count = exercises.count
        let moves = L10n.plural("%lld cviků", count)
        return [minutes, moves].compactMap { $0 }.joined(separator: ", ")
    }

    private func exerciseRow(_ exercise: RecoveryToday.Exercise, active: Bool) -> some View {
        let on = ticked.contains(exercise.key)
        return Button {
            toggle(exercise.key)
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: exercise.name).font(.body).foregroundStyle(on ? Palette.muted : Palette.ink)
                    if let dose = exercise.dose {
                        Text(verbatim: dose).font(Typo.caption).foregroundStyle(active ? Palette.green : Palette.muted)
                    }
                }
                Spacer(minLength: 8)
                ZStack {
                    if on {
                        Circle().fill(Palette.green)
                        Image(systemName: "checkmark").scaledFont(13, weight: .bold).foregroundStyle(Palette.onAccent)
                    } else {
                        Circle().stroke(active ? Palette.green : Palette.faint, lineWidth: 1.5)
                    }
                }
                .frame(width: 30, height: 30)
            }
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(saving || saved)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func showGuide(_ move: RecoveryToday.Exercise) {
        if timerOn && !paused { togglePause() }
        guide = move
    }

    private func timerCard(_ exercise: RecoveryToday.Exercise) -> some View {
        let total = max(exercise.seconds ?? 30, 1)
        let half = (exercise.sides ?? false) && remaining <= total / 2
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(verbatim: "\(current + 1)/\(exercises.count)").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.muted)
                Spacer()
                if exercise.sides ?? false {
                    Text(half ? "Druhá strana" : "První strana").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.green)
                }
            }
            ExerciseInfoButton(name: exercise.name) { showGuide(exercise) }
            Text(verbatim: exercise.name).font(Typo.heading(24)).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
            if let cue = exercise.cue {
                Text(verbatim: cue).font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
            }
            Text(verbatim: Self.countdown(remaining)).font(Typo.number(72)).foregroundStyle(Palette.ink)
                .monospacedDigit()
                .frame(maxWidth: .infinity, alignment: .center)
            ProgressLine(fraction: 1 - Double(remaining) / Double(total), color: Palette.green, height: 6)
            HStack(spacing: 10) {
                SecondaryButton(title: paused ? "Pokračovat" : "Pozastavit", systemImage: paused ? "play.fill" : "pause.fill") { togglePause() }
                SecondaryButton(title: "Další cvik", systemImage: "forward.fill") { finishCurrent() }
            }
            Button("Ukončit časovač") { timerOn = false }
                .font(Typo.caption.weight(.medium)).foregroundStyle(Palette.muted)
                .frame(maxWidth: .infinity)
        }
        .padding(18)
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
    }

    /// 75 → "1:15", 40 → "0:40".
    static func countdown(_ seconds: Int) -> String {
        let s = max(seconds, 0)
        return "\(s / 60):" + String(format: "%02d", s % 60)
    }

    // MARK: Actions

    private func toggle(_ key: String) {
        if ticked.contains(key) { ticked.remove(key) } else { ticked.insert(key) }
        saveIfFinished()
    }

    private func startTimer() {
        guard let first = exercises.firstIndex(where: { !ticked.contains($0.key) }) else { return }
        current = first
        remaining = exercises[first].seconds ?? 30
        endsAt = Date().addingTimeInterval(Double(remaining))
        paused = false
        timerOn = true
    }

    private func togglePause() {
        paused.toggle()
        endsAt = paused ? nil : Date().addingTimeInterval(Double(remaining))
    }

    /// Back from the background, the moves that ended meanwhile are ticked off.
    private func tick() {
        while timerOn, !paused, current < exercises.count, let endsAt {
            let left = Int(endsAt.timeIntervalSinceNow.rounded(.up))
            if left > 0 { remaining = left; return }
            finishCurrent()
        }
    }

    private func finishCurrent() {
        guard current < exercises.count else { timerOn = false; return }
        ticked.insert(exercises[current].key)
        if let next = exercises.indices.first(where: { $0 > current && !ticked.contains(exercises[$0].key) }) {
            current = next
            remaining = exercises[next].seconds ?? 30
            // The next move starts when the last one ended (in the background,
            // not at this tick), or now after Další cvik.
            endsAt = min(endsAt ?? Date(), Date()).addingTimeInterval(Double(remaining))
            paused = false
            // Only the move on now, not each one that ended in the background.
            if endsAt.map({ $0 > Date() }) == true { AccessibilityNotification.Announcement(exercises[next].name).post() }
        } else {
            timerOn = false
        }
        saveIfFinished()
    }

    private func saveIfFinished() {
        guard !saved, !saving, !exercises.isEmpty, exercises.allSatisfy({ ticked.contains($0.key) }) else { return }
        Task { await save() }
    }

    private func save() async {
        guard !saving && !saved else { return }
        guard !model.demo else { saved = true; return }
        saving = true
        defer { saving = false }
        do {
            if item.kind == "mobility", let id = item.savedId {
                try await model.api.finishMobility(id: id)
            } else if item.kind == "mobility" {
                guard let area = mobilityArea, let minutes = item.routine?.minutes else { throw URLError(.cannotParseResponse) }
                try await model.api.saveMobility(date: date, area: area, minutes: minutes, token: automatic ? "auto-" + date : token, done: true)
            } else {
                try await model.api.saveRecoveryDone(date: date, kind: "stretch", sport: item.sport, focus: item.focus)
            }
            saved = true
            timerOn = false
            error = nil
            AccessibilityNotification.Announcement(L10n.tr("Uloženo do plánu dne")).post()
            await model.refresh()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - Regenerace

/// The Regenerace row in the coach's card: a ring of the time already behind
/// and when hard training is fine again.
struct RecoveryTimeRow: View {
    let time: RecoveryTime
    let today: String
    var zone: String? = nil

    var body: some View {
        HStack(spacing: 14) {
            RecoveryRing(progress: time.liveProgress(), size: 38, line: 4)
            VStack(alignment: .leading, spacing: 2) {
                Text("Regenerace").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                if let line = RecoveryTime.hardLine(time, today: today, zone: zone) {
                    Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.muted)
                }
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
                .accessibilityHidden(true)
        }
        .padding(.vertical, 11)
        .contentShape(Rectangle())
    }
}

struct RecoveryRing: View {
    let progress: Double
    var size: CGFloat = 38
    var line: CGFloat = 4

    var body: some View {
        ZStack {
            Circle().stroke(Palette.track, lineWidth: line)
            Circle().trim(from: 0, to: max(0.02, min(1, progress)))
                .stroke(Palette.green, style: StrokeStyle(lineWidth: line, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

extension RecoveryTime {
    /// The share of the time behind now (the server's number is from the last refresh).
    func liveProgress(now: Date = Date()) -> Double {
        guard let start, let ready, ready > start else { return progress }
        return max(0, min(1, now.timeIntervalSince(start) / ready.timeIntervalSince(start)))
    }

    /// A yellow or red morning: hard training waits for a greener one,
    /// whatever the sessions left (Today audit 15).
    static func waitsForGreener(_ zone: String?) -> Bool { zone == "yellow" || zone == "red" }

    /// Hard training is fine already on a green morning: Today's verdict says
    /// it, so the coach's card leaves the row out (Today audit 10).
    static func readyNow(_ time: RecoveryTime, zone: String?, now: Date = Date()) -> Bool {
        !waitsForGreener(zone) && (time.ready.map { $0 <= now } ?? true)
    }

    /// Today's card: "≈8 h, until hard effort"; nil once hard training is fine
    /// again. On a yellow or red morning a greener one has to come too; the
    /// hours are always an estimate.
    func short(zone: String?, sample: Bool = false, now: Date = Date()) -> (value: String, note: String)? {
        let left = sample ? hours : ready.map { Int(($0.timeIntervalSince(now) / 3600).rounded(.up)) } ?? 0
        let greener = Self.waitsForGreener(zone)
        guard left > 0 else { return greener ? (L10n.tr("Ještě ne"), L10n.tr("po zelenějším ránu")) : nil }
        return ("≈" + String(left) + "\u{00A0}h", L10n.tr(greener ? "do tvrdého tréninku, při zelené" : "do tvrdého tréninku"))
    }

    /// "tvrdý trénink zítra odpoledne" / "hard training tomorrow afternoon".
    /// On a yellow or red morning the time still counts, and a greener
    /// morning comes on top of it.
    static func hardLine(_ time: RecoveryTime, today: String, zone: String?, now: Date = Date()) -> String? {
        let ahead = time.ready.flatMap { $0 > now ? part($0, today: today, now: now) : nil }
        if waitsForGreener(zone) {
            return ahead.map { L10n.f("tvrdý trénink %@, po zelenějším ránu", $0) } ?? L10n.tr("tvrdý trénink ne dřív než po zelenějším ránu")
        }
        return time.ready.map { L10n.f("tvrdý trénink %@", part($0, today: today, now: now)) }
    }
}

/// Regenerace from Today (concept B, 2026-11-24): when hard training is fine
/// again as the biggest line, what fits until then, why it takes that long
/// and what helps. Half a day at most, labelled as an estimate, no hours.
struct RecoveryTimeView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        DetailScreen(glow: Palette.Glow.today, title: "Regenerace", pinTitle: true) {
            MobilityLink()
            if let today = model.today, let time = today.recoveryTime {
                RecoveryTimeContent(time: time, today: today.date, zone: today.readiness.zone, tonightNeed: today.tonight?.need)
            } else if model.today == nil {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            } else {
                // Never "hard training now": today's readiness decides.
                Text("Není se z čeho zotavovat. Co se dnes hodí, rozhodne dnešní připravenost.")
                    .font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 24)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .task { if model.today == nil { await model.refresh() } }
    }
}

struct RecoveryTimeContent: View {
    let time: RecoveryTime
    let today: String
    var zone: String? = nil
    /// Tonight's sleep need, the planner's number (review 2026-11-25: the
    /// last night's 8 h 5 min stood beside tonight's 8 h 30 min).
    var tonightNeed: Int? = nil
    var now = Date()

    /// One line of "Proč to trvá": a group of sessions, a morning sign or the readiness.
    struct Reason: Hashable {
        let icon: String
        let color: Color
        let title: String
        let detail: String
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SectionLabel(text: "Tvrdý trénink znovu").padding(.top, 20)
            Text(verbatim: Self.headline(time, today: today, zone: zone, now: now))
                .font(Typo.heading(40, relativeTo: .largeTitle)).foregroundStyle(Palette.ink).padding(.top, 6)
                .fixedSize(horizontal: false, vertical: true)
            Text(verbatim: Self.condition(time, zone: zone, now: now))
                .font(Typo.body).foregroundStyle(Palette.muted).padding(.top, 6)
                .fixedSize(horizontal: false, vertical: true)

            // When the body is ready for each, not a plan of sessions.
            SectionLabel(text: "Co můžeš dělat").padding(.top, 30).padding(.bottom, 10)
            Card {
                VStack(spacing: 0) {
                    let lightLater = time.light.map { $0 > now } ?? false
                    row(icon: "figure.walk", color: Palette.green, title: L10n.tr("Lehký trénink"),
                        detail: L10n.tr(time.legsTired ? "klidné tempo, posilovna bez nohou" : "klidné tempo, jiné svaly"),
                        trailing: lightLater ? time.light.map { RecoveryTime.when($0, today: today, now: now, partOfDay: true) } ?? "" : L10n.tr("už teď"),
                        ready: !lightLater)
                    Divider().overlay(Palette.hairline)
                    row(icon: "flame.fill", color: Palette.amber, title: L10n.tr("Tvrdý trénink"),
                        detail: L10n.tr(time.legsTired ? "intervaly, těžké nohy" : "intervaly, těžká posilovna"),
                        trailing: Self.hardRow(time, today: today, zone: zone, now: now))
                }
            }

            let reasons = Self.reasons(time, today: today, zone: zone, now: now)
            if !reasons.isEmpty {
                SectionLabel(text: "Proč to trvá").padding(.top, 30).padding(.bottom, 10)
                Card {
                    VStack(spacing: 0) {
                        ForEach(Array(reasons.enumerated()), id: \.offset) { index, reason in
                            if index > 0 { Divider().overlay(Palette.hairline) }
                            row(icon: reason.icon, color: reason.color, title: reason.title, detail: reason.detail)
                        }
                    }
                }
            }

            // Only after a short night: tomorrow's signs come from the next one.
            if let sleep = time.causes.first(where: { $0.kind == "sleep" }), let need = tonightNeed ?? sleep.need, need > 0 {
                SectionLabel(text: "Co pomůže").padding(.top, 30).padding(.bottom, 10)
                Card {
                    row(icon: "bed.double.fill", color: Palette.indigo, title: L10n.tr("Dnes se pořádně vyspi"),
                        detail: L10n.f("%@ spánku může čekání zkrátit", Fmt.duration(need)))
                }
            }

            Text("Aktualizuje se každé ráno. Nejde o lékařské hodnocení.")
                .font(Typo.caption).foregroundStyle(Palette.muted).padding(.top, 14)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func row(icon: String, color: Color, title: String, detail: String, trailing: String = "", ready: Bool = false) -> some View {
        HStack(spacing: 14) {
            Image(systemName: icon).scaledFont(15, weight: .semibold, cap: .denseCap).foregroundStyle(color)
                .frame(width: 38, height: 38).background(color.opacity(0.16), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: title).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Text(verbatim: detail).font(Typo.caption).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .layoutPriority(1)
            Spacer(minLength: 8)
            if ready {
                Label(trailing, systemImage: "checkmark").font(Typo.bodyStrong).foregroundStyle(Palette.green).lineLimit(1)
            } else if !trailing.isEmpty {
                Text(verbatim: trailing).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.trailing).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: 130, alignment: .trailing)
            }
        }
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }

    private static func capitalized(_ s: String) -> String {
        s.prefix(1).uppercased(with: L10n.locale) + s.dropFirst()
    }

    /// "Saturday morning" / "V sobotu dopoledne"; once passed: a green morning or now.
    static func headline(_ time: RecoveryTime, today: String, zone: String?, now: Date) -> String {
        if let ready = time.ready, ready > now { return capitalized(RecoveryTime.when(ready, today: today, now: now, partOfDay: true)) }
        return L10n.tr(RecoveryTime.waitsForGreener(zone) ? "Další zelené ráno" : "Už teď")
    }

    /// Under the headline: always an estimate; on a yellow or red morning the condition.
    static func condition(_ time: RecoveryTime, zone: String?, now: Date) -> String {
        let ahead = time.ready.map { $0 > now } ?? false
        switch (ahead, RecoveryTime.waitsForGreener(zone)) {
        case (true, true): return L10n.tr("Odhad, pokud bude to ráno připravenost zelená.")
        case (false, true): return L10n.tr("Tělo se z tréninku zotavilo. Tvrdý trénink čeká na zelené ráno.")
        default: return L10n.tr("Odhad z tvých tréninků, spánku a tepu.")
        }
    }

    /// The hard row's time, with the same condition as the headline.
    static func hardRow(_ time: RecoveryTime, today: String, zone: String?, now: Date) -> String {
        let greener = RecoveryTime.waitsForGreener(zone)
        guard let ready = time.ready, ready > now else { return L10n.tr(greener ? "po zeleném ránu" : "už teď") }
        let when = RecoveryTime.when(ready, today: today, now: now, partOfDay: true)
        return greener ? L10n.f("%@, při zelené", when) : when
    }

    /// The sessions grouped by what they were (three "Gym, upper body" in one
    /// line), each with its days and when it is rested; then the morning's
    /// signs; then a yellow or red readiness.
    static func reasons(_ time: RecoveryTime, today: String, zone: String?, now: Date) -> [Reason] {
        var groups: [[RecoveryTime.Cause]] = []
        for c in time.causes where c.isSession {
            if let i = groups.firstIndex(where: { $0[0].kind == c.kind && $0[0].title == c.title }) { groups[i].append(c) } else { groups.append([c]) }
        }
        var out: [Reason] = groups.map { group in
            let first = group[0]
            let (icon, color) = look(first.kind)
            let title = group.count > 1 ? (first.title ?? "") + ", " + L10n.plural("%lld tréninků", group.count) : first.title ?? ""
            let names = group.compactMap(\.date).sorted().map { RecoveryTime.pastDay($0, today: today) }
            var days = names.count < 2 ? names.first ?? "" : L10n.f("%@ a %@", names.dropLast().joined(separator: ", "), names.last ?? "")
            if group.count == 1, let detail = first.detail { days += ", " + detail }
            var parts = [capitalized(days)]
            if let ready = group.compactMap(\.ready).max(), ready > now {
                let when = RecoveryTime.when(ready, today: today, now: now)
                parts.append(L10n.f(first.kind == "gym" ? "Svaly budou odpočaté %@" : "Únava odezní %@", when))
            }
            return Reason(icon: icon, color: color, title: title, detail: parts.joined(separator: ". "))
        }
        for c in time.causes where !c.isSession {
            let (icon, color) = look(c.kind)
            out.append(Reason(icon: icon, color: color, title: Self.title(c), detail: Self.detail(c, today: today)))
        }
        if RecoveryTime.waitsForGreener(zone) {
            out.append(Reason(icon: "gauge.with.dots.needle.33percent", color: zone == "red" ? Palette.red : Palette.amber,
                              title: L10n.tr(zone == "red" ? "Dnes nízká připravenost" : "Dnes nižší připravenost"),
                              detail: L10n.tr("Tvrdý trénink potřebuje zelené ráno")))
        }
        return out
    }

    static func look(_ kind: String) -> (String, Color) {
        switch kind {
        case "ride": return ("bicycle", Palette.amber)
        case "run": return ("figure.run", Palette.amber)
        case "swim": return ("figure.pool.swim", Palette.amber)
        case "walk": return ("figure.walk", Palette.amber)
        case "gym": return ("dumbbell.fill", Palette.amber)
        case "sleep": return ("moon.fill", Palette.indigo)
        case "hrv": return ("waveform.path.ecg", Palette.blue)
        default: return ("heart.fill", Palette.rust)
        }
    }

    static func title(_ c: RecoveryTime.Cause) -> String {
        switch c.kind {
        case "sleep": return L10n.tr("Krátký spánek")
        case "hrv": return "HRV"
        case "restingHR": return L10n.tr("Klidový tep")
        default: return c.title ?? ""
        }
    }

    static func detail(_ c: RecoveryTime.Cause, today: String) -> String {
        switch c.kind {
        case "sleep":
            let slept = c.minutes.map(Fmt.duration) ?? ""
            guard c.minutes != nil, let need = c.need, need > 0 else { return slept }
            return L10n.f("%@ z potřebných %@", slept, Fmt.duration(need))
        case "hrv":
            return (c.value.map { "\($0) ms, " } ?? "") + L10n.tr("pod obvyklým rozmezím")
        case "restingHR":
            return (c.value.map { "\($0) bpm, " } ?? "") + L10n.tr("nad obvyklým rozmezím")
        default:
            return [c.date.map { RecoveryTime.pastDay($0, today: today) }, c.detail].compactMap { $0 }.joined(separator: ", ")
        }
    }
}

struct MobilityLink: View {
    var body: some View {
        NavigationLink { MobilitySetup() } label: {
            Label(L10n.pick("Mobilita", "Mobility"), systemImage: "figure.flexibility")
                .foregroundStyle(Palette.ink).frame(maxWidth: .infinity, alignment: .leading).padding(16)
        }.buttonStyle(.plain)
    }
}

private struct MobilitySetup: View {
    @Environment(AppModel.self) private var model
    @State private var area = "full"
    @State private var minutes = 10
    @State private var preview: RecoveryToday.Item?
    @State private var days = Set<String>()
    @State private var weekly = Set<Int>()
    @State private var mode = "suggest"
    @State private var loaded = false
    @State private var preferredMinutes = 10
    @State private var customized = false
    @State private var busy = false
    @State private var message: String?
    private var cs: Bool { L10n.language == "cs" }
    private var dates: [String] {
        let now = Date()
        return (0..<7).compactMap { offset in
            Calendar.current.date(byAdding: .day, value: offset, to: now).map { AppModel.localDate($0) }
        }
    }

    var body: some View {
        Form {
            Section {
                if let pick = model.today?.recovery?.suggestion, !customized {
                    Text(verbatim: pick.reason).font(.callout)
                }
                Picker(L10n.pick("Zaměření", "Focus"), selection: $area) {
                    Text(verbatim: L10n.pick("Celé tělo", "Full body")).tag("full")
                    Text(verbatim: L10n.pick("Ramena a paže", "Shoulders and arms")).tag("upper")
                    Text(verbatim: L10n.pick("Kyčle a nohy", "Hips and legs")).tag("lower")
                    Text(verbatim: L10n.pick("Záda", "Back")).tag("back")
                }
                Picker(L10n.pick("Délka", "Duration"), selection: $minutes) {
                    ForEach([5, 10, 15, 20, 30], id: \.self) { m in Text(verbatim: "\(m) min").tag(m) }
                }
                Button(L10n.pick("Prohlédnout a cvičit", "Preview and start")) {
                    Task { await run { preview = try await model.api.mobilityPreview(area: area, minutes: minutes) } }
                }
            } footer: {
                Text(verbatim: L10n.pick("Bez náčiní. V náhledu najdeš u každého cviku postup a ukázku. Pokud tě pohyb bolí, zastav.", "No equipment needed. Preview each move for instructions and a demo. Stop if a movement hurts."))
            }
            Section {
                Picker(L10n.pick("Režim", "Mode"), selection: $mode) {
                    Text(verbatim: L10n.pick("Doporučovat", "Suggest")).tag("suggest")
                    Text(verbatim: L10n.pick("Plánovat každý týden", "Plan weekly")).tag("auto")
                    Text(verbatim: L10n.pick("Pouze ručně", "Manual only")).tag("manual")
                }
                if mode != "manual" {
                    Picker(L10n.pick("Nejvýše", "Up to"), selection: $preferredMinutes) {
                        ForEach([5, 10, 15, 20, 30], id: \.self) { m in Text(verbatim: String(m) + " min").tag(m) }
                    }
                }
                if mode == "auto" {
                    ForEach(1..<8, id: \.self) { n in
                        let titles = cs ? ["Pondělí","Úterý","Středa","Čtvrtek","Pátek","Sobota","Neděle"] : ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].map(L10n.added)
                        Button {
                            if !weekly.insert(n).inserted { weekly.remove(n) }
                        } label: {
                            HStack {
                                Text(verbatim: titles[n-1]).foregroundStyle(Palette.ink)
                                Spacer()
                                Image(systemName: weekly.contains(n) ? "checkmark.circle.fill" : "circle")
                            }
                        }
                    }
                }
                Button(L10n.pick("Uložit režim", "Save mode")) { Task { await saveMode() } }
                    .disabled(mode == "auto" && weekly.isEmpty)
            } header: {
                Text(verbatim: L10n.pick("Mobilita na Dnes", "Mobility on Today"))
            } footer: {
                Text(verbatim: L10n.pick("Ve vybrané dny Aurin ráno sestaví mobilitu podle zátěže. Ruční plány mají přednost. Rozcvičku a protažení v posilovně nastavíš zvlášť.", "On selected days, Aurin builds a session from your training that morning. Manual plans take priority. Gym warm-ups and stretches have separate settings."))
            }.disabled(!loaded)
            Section {
                ForEach(dates, id: \.self) { day in
                    Button {
                        if !days.insert(day).inserted { days.remove(day) }
                    } label: {
                        HStack {
                            Text(verbatim: Fmt.dayShort(day, today: dates[0])).foregroundStyle(Palette.ink)
                            Spacer()
                            Image(systemName: days.contains(day) ? "checkmark.circle.fill" : "circle")
                        }
                    }
                }
                Button(L10n.pick("Naplánovat vybrané dny", "Schedule selected days")) {
                    Task { await schedule() }
                }.disabled(days.isEmpty)
            } header: {
                Text(verbatim: L10n.pick("Na příštích sedm dní", "Next seven days"))
            } footer: {
                Text(verbatim: L10n.pick("Stávající mobilitu nepřepíšeme. Plán se další týden neopakuje.", "Existing mobility sessions are kept. This schedule does not repeat next week."))
            }
            if let message { Text(verbatim: message) }
            if busy { ProgressView() }
        }
        .disabled(busy || model.demo)
        .navigationTitle(L10n.pick("Mobilita", "Mobility"))
        .task {
            guard !loaded && !model.demo else { return }
            if let pick = model.today?.recovery?.suggestion {
                area = pick.area
                minutes = pick.minutes
            }
            do {
                let prefs = try await model.api.mobilitySettings()
                mode = prefs.mode
                weekly = Set(prefs.days)
                preferredMinutes = prefs.minutes
                loaded = true
            } catch { message = error.localizedDescription }
        }
        .onChange(of: area) { _, _ in if loaded { customized = true } }
        .onChange(of: minutes) { _, _ in if loaded { customized = true } }
        .navigationDestination(item: $preview) { item in
            RecoveryRoutineView(item: item, date: AppModel.localDate(Date()), mobilityArea: area)
        }
    }

    private func run(_ action: () async throws -> Void) async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do { try await action() } catch { message = error.localizedDescription }
    }

    private func saveMode() async {
        await run {
            let prefs = try await model.api.setMobilitySettings(mode: mode, days: weekly, minutes: preferredMinutes)
            if prefs.mode == "suggest" { try await model.api.recommendLess(kind: "stretch", less: false) }
            await model.refresh()
            message = L10n.pick("Režim uložen.", "Mode saved.")
        }
    }

    private func schedule() async {
        await run {
            for day in days.sorted() {
                try await model.api.saveMobility(date: day, area: area, minutes: minutes, token: UUID().uuidString, done: false)
                days.remove(day)
            }
            message = L10n.pick("Plán je uložený.", "Schedule saved.")
        }
        await model.refresh()
    }
}

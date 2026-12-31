import HealthKit
import SwiftUI
import WatchKit

/// The Apple Watch app: Today from the iPhone (WatchStore), drawn in the
/// watch's own black with a coloured glow per page.
@main
struct AurinWatchApp: App {
    @StateObject private var store = WatchStore.shared
    @Environment(\.scenePhase) private var phase
    @WKApplicationDelegateAdaptor(WatchAppDelegate.self) private var delegate

    init() {
        // "Not sure" answers kept under an old exercise name (WatchShared/ExerciseRenames.swift).
        ExerciseName.moveKeptChoices()
    }

    var body: some Scene {
        WindowGroup {
            WatchRoot()
                .environmentObject(store)
                .task { store.start() }
                .onChange(of: phase) { _, now in
                    if now == .active {
                        Task { await GymStore.shared.endLeftover() }
                        store.ask()
                        WatchAlarm.shared.schedule()
                    }
                    if now == .background {
                        store.sendDrink()
                        store.scheduleMorning()
                    }
                }
        }
        // In the morning: today from the server before the first look at the watch.
        .backgroundTask(.appRefresh(WatchStore.morningTask)) {
            await WatchStore.shared.fromServer()
            await WatchStore.shared.scheduleMorning()
        }
        // Today from the iPhone while the app is in the background: taken now,
        // so the watch face moves on without opening the app (watch audit F2).
        .backgroundTask(.watchConnectivity) {
            await WatchStore.shared.receivePending()
        }
        // The coach's pushes from the iPhone, in the watch's own look.
        WKNotificationScene(controller: CoachNotificationController.self, category: "COACH_SWAP")
        WKNotificationScene(controller: CoachNotificationController.self, category: "COACH_REPLY")
        WKNotificationScene(controller: CoachNotificationController.self, category: "COACH_ACTION")
    }
}

/// Training mode on the iPhone starts the gym here (HKHealthStore.startWatchApp
/// in App/LiveWorkout.swift): the watch opens it and runs the workout.
@MainActor
final class WatchAppDelegate: NSObject, WKApplicationDelegate {
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        GymStore.shared.openFromPhone()
    }

    /// Relaunched while the gym's workout was running: it goes on where it was.
    func handleActiveWorkoutRecovery() {
        Task {
            guard await GymWorkout.shared.recover() else { return }
            GymStore.shared.openedFromPhone = true
        }
    }
}

struct WatchRoot: View {
    @EnvironmentObject private var store: WatchStore
    @ObservedObject private var alarm = WatchAlarm.shared
    @ObservedObject private var gym = GymStore.shared
    @State private var page = WatchDemo.value("-page") ?? "readiness"
    @State private var path = NavigationPath()
    @Environment(\.legibilityWeight) private var legibility
    /// Bold Text, for W.serif and W.news: drawn again when it changes.
    @State private var bold = false

    var body: some View {
        Group {
            if WatchDemo.flag("-face"), let s = store.snapshot {
                DemoFace(s: s)
            } else if WatchDemo.flag("-ringing") {
                NavigationStack { AlarmRinging() }
            } else if WatchDemo.flag("-dimmed") {
                // Always-On, which the simulator can't be put in.
                pages.environment(\.isLuminanceReduced, true)
            } else {
                pages
            }
        }
        .id(bold)
        .onChange(of: legibility, initial: true) { _, now in
            W.boldText = now == .bold
            bold = W.boldText
        }
    }

    private var pages: some View {
        // By the crown: readiness, then the day's training (TrainingPage) and food and drink (FoodPage).
        NavigationStack(path: $path) {
            TabView(selection: $page) {
                Group {
                    if let snapshot = store.snapshot, snapshot.date == WatchStore.localDate(WatchDemo.now) {
                        // Drawn again at noon, when the night stops being awaited.
                        TimelineView(.explicit([WatchStore.noon()])) { _ in
                            if store.nightPending {
                                ReadinessHome(s: snapshot, stale: .night)
                            } else {
                                ReadinessHome(s: snapshot)
                            }
                        }
                    } else if let snapshot = store.snapshot {
                        // The last day greyed while today comes (point 6 of the 2026-11-02 review).
                        ReadinessHome(s: snapshot, stale: store.todayFailed ? .failed : .loading)
                    } else {
                        WaitingView()
                    }
                }
                .tag("readiness")
                // The rest in the order Settings → Apple Watch on the iPhone gives.
                ForEach(store.settings.pages.filter { $0 != "readiness" }, id: \.self) { page in
                    switch page {
                    case "training": TrainingPage().tag("training")
                    case "food": FoodPage().tag("food")
                    default: EmptyView()
                    }
                }
            }
            .tabViewStyle(.verticalPage)
            .onOpenURL(perform: open)
            // The page by the crown, for the iPhone's "Nahlásit problém" (WatchReport).
            .onChange(of: page, initial: true) { _, page in WatchReport.visit(page) }
            .onChange(of: path.count) { _, count in if count == 0 { WatchReport.visit(page) } }
            .fullScreenCover(isPresented: $gym.openedFromPhone, onDismiss: { WatchReport.visit(page) }) {
                GymSessionView().onAppear { WatchReport.visit("gym") }
                    .transformEnvironment(\.isLuminanceReduced) { if WatchDemo.flag("-dimmed") { $0 = true } }
            }
            // Here, not inside a page: the vertical pages are lazy, and a
            // destination declared in one was never found by the stack.
            .navigationDestination(for: WatchSnapshot.Session.self) { session in
                RideDetail(session: session).onAppear { WatchReport.visit("training/session") }
            }
            .navigationDestination(for: RaceDay.self) { race in
                RaceDetail(race: race).onAppear { WatchReport.visit("training/race") }
            }
            .navigationDestination(for: FoodPage.Page.self) { page in
                Group {
                    switch page {
                    case .water: WaterPage()
                    case .drinks: DrinksList()
                    }
                }
                .onAppear { WatchReport.visit("food/\(page)") }
            }
            .navigationDestination(for: ReadinessHome.Page.self) { page in
                Group {
                    if let s = store.snapshot {
                        switch page {
                        case .why: WhyDetail(s: s)
                        case .sleep: SleepDetail(s: s)
                        case .restingHR: MetricDetail(s: s, metric: .restingHR)
                        case .hrv: MetricDetail(s: s, metric: .hrv)
                        case .strain: StrainDetail(s: s)
                        case .alarm: AlarmView()
                        case .coach: CoachView()
                        }
                    }
                }
                .onAppear { WatchReport.visit("readiness/\(page)") }
            }
        }
        // Ringing, or snoozed (watch concept 08): closing the Snoozed screen leaves the alarm snoozed.
        .fullScreenCover(isPresented: Binding(get: { alarm.ringing || alarm.snoozedUntil != nil },
                                              set: { if !$0 { if alarm.ringing { alarm.stop() } else { alarm.hideSnoozed() } } })) {
            AlarmRinging().onAppear { WatchReport.visit("alarmRinging") }
        }
        .overlay {
            if let demo = WatchDemo.party {
                WaterPartyView(party: demo.party, still: demo.at) {}
            } else if let party = store.party {
                WaterPartyView(party: party) { store.endParty() }.id(party.start)
            }
        }
        .task { openDemo() }
    }

    /// The sample day's screenshots (WatchDemo): a detail as its complication
    /// opens it, or the gym session as Training mode on the iPhone does.
    private func openDemo() {
        guard WatchDemo.on else { return }
        if let target = WatchDemo.value("-open"), let url = URL(string: "aurinwatch://open/" + target) { open(url) }
        if WatchDemo.flag("-gym") { gym.openedFromPhone = true }
        if let food: FoodPage.Page = ["water": .water, "drinks": .drinks][WatchDemo.value("-food") ?? ""] { path.append(food) }
        if WatchDemo.flag("-answer") { CoachStore.shared.showSample() }
        if WatchDemo.flag("-poured") { store.addWater(ml: 330, name: W.tr("Voda", "Water")) }
    }

    /// A tap on a complication (aurinwatch://open/<page>, AurinWatchWidgets Link):
    /// its page, and the detail for a number.
    private func open(_ url: URL) {
        guard url.scheme == "aurinwatch", !gym.openedFromPhone else { return }
        path = NavigationPath()
        let target = url.lastPathComponent
        let details: [String: ReadinessHome.Page] = ["why": .why, "sleep": .sleep, "restingHR": .restingHR, "hrv": .hrv, "strain": .strain, "alarm": .alarm]
            .merging(WatchDemo.on ? ["coach": .coach] : [:]) { first, _ in first }
        let detail = details[target]
        let pages = store.settings.pages
        if target == "training" || target == "food", pages.contains(target) {
            page = target
        } else {
            page = "readiness"
        }
        if let detail, let snapshot = store.snapshot, ReadinessHome.canOpen(detail, snapshot) { path.append(detail) }
    }
}

/// Nothing from the iPhone yet, the first launch (watch audit G4): getting it, not signed in
/// (the iPhone signs the watch in), or no connection with Try again; before,
/// it always said to open Aurin on the iPhone, while it was loading too.
struct WaitingView: View {
    @EnvironmentObject private var store: WatchStore

    private enum Phase { case loading, signedOut, failed }

    private var state: Phase {
        if !WatchAPI.signedIn, !WatchDemo.on { return .signedOut }
        return store.todayFailed ? .failed : .loading
    }

    var body: some View {
        let state = state
        VStack(spacing: 8) {
            Ring(fraction: 0, color: W.green, size: 64) {
                if state == .loading {
                    ProgressView()
                } else {
                    Image(systemName: "iphone")
                        .watchFont(20)
                        .foregroundStyle(W.green)
                }
            }
            switch state {
            case .loading:
                Text(W.tr("Načítám dnešek…", "Getting today…"))
                    .font(W.serif(19))
            case .signedOut:
                Text(W.tr("Otevři Aurin v iPhonu", "Open Aurin on your iPhone"))
                    .font(W.serif(19))
                    .multilineTextAlignment(.center)
                Text(W.tr("Jednou ho otevři a hodinky se přihlásí.", "Open Aurin on your iPhone once to sign in."))
                    .font(W.news(13))
                    .foregroundStyle(W.secondary)
                    .multilineTextAlignment(.center)
            case .failed:
                Text(W.tr("Bez spojení.", "No connection."))
                    .font(W.serif(19))
                Text(W.tr("Otevři Aurin v iPhonu.", "Open Aurin on your iPhone."))
                    .font(W.news(13))
                    .foregroundStyle(W.secondary)
                    .multilineTextAlignment(.center)
                Button(W.tr("Zkusit znovu", "Try again")) { store.ask() }
                    .buttonStyle(.watch(.glass))
            }
        }
        .padding(.horizontal, 6)
        .watchBackground { WatchLand() }
    }
}

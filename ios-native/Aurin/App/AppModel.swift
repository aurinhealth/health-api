import AuthenticationServices
import Foundation
import Observation
import SwiftUI

/// App state: signed in or not, the screens' data and the navigation. The
/// work is in its extensions: AppModel+Session (signing in and out),
/// AppModel+Loading (the screens from the server), AppModel+Writes (through
/// WriteQueue) and AppModel+Cycle. Each sign-in is an AccountScope; each tab's
/// data has its own store (ScreenStore.swift).
@MainActor
@Observable
final class AppModel {
    enum Phase: Equatable {
        case signedOut
        case signedIn
    }

    var phase: Phase

    // MARK: - The screens' data

    /// Each tab's data in its own store, so a view follows only the screen it
    /// shows; the properties below read and write them.
    @ObservationIgnored let todayScreen = PatchedScreen<TodaySnapshot>(patch: OutboxPatch.today)
    @ObservationIgnored let foodScreen = PatchedScreen<FoodSnapshot>(patch: OutboxPatch.food)
    @ObservationIgnored let healthScreen = ScreenStore<HealthSnapshot>()
    @ObservationIgnored let trainingScreen = ScreenStore<TrainingSnapshot>()

    var today: TodaySnapshot? {
        get { todayScreen.value }
        set { todayScreen.value = newValue }
    }
    /// An iPhone without a watch or ring (audit 14.2), from today's data:
    /// Health and the readiness detail explain it instead of waiting for a night.
    var noWearable: Bool { !demo && today?.readiness.withoutWearable == true }
    var training: TrainingSnapshot? {
        get { trainingScreen.value }
        set { trainingScreen.value = newValue }
    }
    var trainingError: String? {
        get { trainingScreen.error }
        set { trainingScreen.error = newValue }
    }
    /// The training calendar's days by date (Training → the strip and month).
    var calendar: [String: CalendarDay] = [:]
    /// Readiness, sleep, strain and HRV by date (Today → the month calendar).
    var dayValues: [String: DayValues] = [:]
    /// The strain of past days before this week, by date, as Today shows it for
    /// that day (Training → the day chosen in the calendar).
    var pastStrain: [String: Double] = [:]
    var health: HealthSnapshot? {
        get { healthScreen.value }
        set { healthScreen.value = newValue }
    }
    var healthError: String? {
        get { healthScreen.error }
        set { healthScreen.error = newValue }
    }
    var food: FoodSnapshot? {
        get { foodScreen.value }
        set { foodScreen.value = newValue }
    }
    var foodError: String? {
        get { foodScreen.error }
        set { foodScreen.error = newValue }
    }
    /// A write or a refresh that failed while data is on screen: shown on top
    /// of every tab for 6 s or until tapped away (the screens' own errors show
    /// only without data).
    var notice: String?
    /// Settings open straight on Zdroje dat (Today's "Připojit zařízení").
    var settingsOpenSources = false
    var loading = false
    /// Loading with no day on screen yet: the day arrows and swipes wait. With
    /// one (saved or loaded) they work while the refresh goes on behind.
    var dayLocked: Bool { loading && today == nil }
    /// The pill on top while the app syncs after opening (RootView SyncPill):
    /// "Synchronizuji…", "Synchronizováno" for a moment, or a failure to retry.
    var syncStatus: SyncStatus?
    enum SyncStatus: Equatable { case syncing, done, failed }
    /// The sign-in under way, so only its own button turns into a spinner.
    var signingInWith: SignInMethod?
    enum SignInMethod: Equatable { case apple, google, passkey }
    var signingIn: Bool { signingInWith != nil }
    var errorMessage: String?
    /// Sample data instead of the server ("-demo": screenshots and UI tests).
    var demo: Bool
    /// The last refresh failed for lack of a connection: the screens show the
    /// data saved on the phone (SnapshotCache) with a note.
    var offline = false
    /// The day on the Today, Food and Health screens, nil for today. Only Food
    /// goes ahead (meals planned or copied into the coming days).
    var selectedDate: String?
    /// Food reaches this many days past today.
    static let foodDaysAhead = 14
    /// The chosen day lies after today (Food only).
    var showsFutureDay: Bool { selectedDate.map { $0 > Self.localDate(Date()) } ?? false }
    /// A day gone by has changed since the week was asked for (WeekTarget.swift).
    @ObservationIgnored var weekBehind = false
    /// Stav sportovce on Today (active, sick, injured, on a break).
    var athleteStatus: AthleteStatus? {
        didSet { if athleteStatus != oldValue { WatchBridge.shared.update(status: athleteStatus) } }
    }
    /// Cycle tracking (AppModel+Cycle.swift): nil until loaded, `available`
    /// false unless the profile's sex is female.
    var cycle: CycleResponse?
    /// The loaded months of the cycle by "YYYY-MM", for the strip of days.
    var cycleMonths: [String: [CycleDay]] = [:]
    /// The timelines of the nights on the Sleep widget (SleepPictures.swift), by day and length.
    var nightDetails: [String: NightDetail] = [:]
    /// What the journal's habits go with, for readiness (Patterns.swift): nil until loaded.
    var patterns: JournalImpact?
    /// The day they were loaded on: a new morning changes them.
    var patternsDay: String?
    /// Svaly (MuscleViews.swift): loaded by the widgets, the screen and the
    /// gym builder, whichever comes first.
    var muscleFatigue: MuscleFatigue?
    /// When the muscles came from the server; nil after a gym day was saved (musclesStale).
    @ObservationIgnored var musclesAt: Date?
    /// Weekly recalculation offer when missed sessions throw off the remaining week.
    var weekRecalc: WeekRecalc?
    /// Apple Health's cycle data went to the server in this run of the app.
    @ObservationIgnored var cycleHealthSynced = false

    /// This sign-in (AccountScope): ended by every sign-out, so an answer
    /// asked for before it is dropped (stillSignedIn) and its loads stop.
    @ObservationIgnored var scope = AccountScope()
    /// Still the sign-in that asked: checked after every await that brings data.
    func stillSignedIn(_ asked: AccountScope) -> Bool { asked === scope && !asked.ended && phase == .signedIn }

    /// The server answered 426: this build is too old (src/app-version.js).
    var updateRequired = false
    /// When each tab's data last came from the server, and for which day. The
    /// screens open with the copy saved on the phone; refreshIfStale loads it again.
    @ObservationIgnored var fetched: [AppTab: (at: Date, day: String)] = [:]
    /// Food's load on its way, so Today's goals check waits for it instead of a second request (review 2026-11-24 point 15).
    @ObservationIgnored var foodLoad: Task<Void, Never>?
    /// Health detail charts (GET /app/api/health/series) kept for the session; see healthSeries(metric:period:).
    @ObservationIgnored var seriesCache: [String: (at: Date, day: String, scope: AccountScope, series: HealthSeries)] = [:]
    @ObservationIgnored var seriesRound = 0
    /// Counts every load of a tab's data: the coach's text asks again after
    /// any change (CoachTextCard), and the server writes it anew when it differs.
    var dataRevision = 0
    /// Bumped only when Today comes from the server (not by a waiting write over it),
    /// so Today's cards ask their own endpoints once per load.
    var todayRevision = 0
    /// When the two revisions last moved: opening the app or pulling down with
    /// the same Today answer moves them again only after ten minutes.
    @ObservationIgnored var coachAskedAt = Date.distantPast
    /// The day the screens show: the chosen one, else today (so a load from
    /// 23:58 counts as stale after midnight).
    var shownDay: String { selectedDate ?? Self.localDate(Date()) }
    /// The day in a tab's month, week and day bar: the one picked, not the one
    /// whose data is still on screen while it loads (DaySwipe shows that one
    /// as saved or as empty cards), so the week and the numbers never show two
    /// days. The demo shows its sample day.
    func headerDay(_ drawn: String) -> String { demo ? drawn : shownDay }
    /// The "+" sheet is open: what it adds goes to today, whatever day the
    /// screens show (weight always did).
    var writesToday = false
    /// The day chosen on the day pill of an add flow (DayPill), until that flow closes.
    var addDay: String?
    /// The open day of Food → Week (WeekDaySheet), so its sent writes stay drawn too.
    @ObservationIgnored weak var daySheet: PatchedScreen<FoodSnapshot>?
    /// The day food and drinks are written to.
    var writeDay: String { addDay ?? (writesToday ? Self.localDate(Date()) : shownDay) }
    /// The open tab and each tab's navigation stack, so cards, widgets and
    /// links (aurin://open/sleep) can open any detail.
    var tab: AppTab = .today
    var paths: [AppTab: [AppRoute]] = [:]
    /// The training plans as last loaded: the pages of Choose a plan open from them at once.
    var trainingPlans: TrainingPlans?
    /// Tabs whose first page has a page pushed over it outside `paths` (a
    /// NavigationLink): the tab bar hides there as on every detail.
    var coveredRoots: Set<AppTab> = []
    /// The page a tab opened from a card outside `paths` (CardLink), until it is fully closed:
    /// `coveredRoots` ends as soon as a finger starts to drag the page back.
    var cardPages: [AppTab: UUID] = [:]
    /// A page stands over the tab's first page, also while it is being dragged back.
    func isCovered(_ tab: AppTab) -> Bool { !(paths[tab] ?? []).isEmpty || cardPages[tab] != nil }
    /// The coach is locked for this account: the paywall is on and there is no
    /// Aurin Pro (subscription status, read with the Pro banner on Today).
    /// Subpages then show "Unlock with Pro" instead of the coach (Pro concept).
    var coachLocked = false
    /// The Pro banner shows on Today: the coach card then leaves out its own
    /// "Personal coach advice is in Aurin Pro" (UX review 2026-12-10, point 11).
    var proBannerShown = false
    /// After the first sign-in: the profile setup has not been done yet.
    var needsSetup = false
    /// checkSetup has answered since this sign-in: until then the tabs wait
    /// (RootView), so a new account's Today never loads or syncs before the
    /// consent to health data is known.
    var setupChecked = false
    /// Health data paused in Settings → Soukromí a data (AppModel+HealthPause):
    /// the app shows only the paused screen, also before the server answers.
    var healthPaused = UserDefaults.standard.bool(forKey: AppModel.healthPausedKey)
    /// AI turned off by its consent (Settings → Privacy & data, AppModel+AI):
    /// the coach's rows and tiles hide, the coach entry asks for the consent.
    /// Not the same as no Aurin Pro, which shows the paywall as before.
    var aiOff = UserDefaults.standard.bool(forKey: AppModel.aiOffKey)
    @ObservationIgnored var aiConsentLoaded = false
    /// "Zapnout znovu" on the paused screen: the setup shows only the consent.
    var resumingHealth = false
    /// The "Příště přes Face ID" sheet, the next time the app opens after the
    /// first e-mail sign-in on this phone (PasskeyOfferLater, RootView).
    var passkeyOffer = false
    /// Cycle tracking was on before it had its own consent (src/cycle-store.js
    /// consentNeeded): its consent sheet, once per launch until answered (RootView).
    var cycleConsentAsk = false
    @ObservationIgnored var cycleConsentAsked = false
    /// The last sign-in failed for want of an invite: the sign-in offers the waitlist.
    var notInvited = false
    /// A full-screen flow (Režim tréninku) hides the tab bar.
    var immersive = false
    /// Režim tréninku hidden with its arrow: the workout goes on and a bar
    /// over the tab bar leads back (MinimizedGymBar).
    var minimizedGym: MinimizedGym?
    /// The warm-up, cardio or stretching open in the running workout (LivePart).
    @ObservationIgnored var livePart: LivePart?
    /// Sets ticked on the lock screen being saved after a launch (takeLockTicks).
    @ObservationIgnored var lockTicks: Task<Void, Never>?
    /// The writes waiting to go out (WriteQueue.swift); the screens show them meanwhile.
    @ObservationIgnored let writes: WriteQueue
    var outbox: [OutboxItem] { writes.items }
    /// A waiting write the server turned down, shown until tapped away.
    var outboxNote: String? {
        get { writes.note }
        set { writes.note = newValue }
    }
    /// A done activity just sent to the apps chosen in Zdroje dat (Aurin posílá): the
    /// toast "Odesláno do 2 aplikací" and its sheet (SyncViews.swift).
    var syncReport: SyncReport?
    /// A deleted workout waiting a few seconds for "Zpět" (RootView): the
    /// deletion reaches the server and Apple Health only after that.
    var undoToast: PlanToast?
    /// "Uloženo. Díky, po kontrole ho najdou i ostatní." after a food read from
    /// its label was suggested for everyone (suggestNewFood).
    var thanks: String?
    /// AI lookups and meal photos from "Co přidáme?" that go on after it
    /// closes; each waits under its meal in Jídlo (AppModel+PendingFood.swift).
    var pendingFoods: [PendingFood] = PendingFood.saved()
    @ObservationIgnored var pendingPhotos: [UUID: UIImage] = [:]
    /// "„Rohlík“ dohledáno, čeká v Jídle" for a few seconds, the sheet closed (RootView).
    var foodReady: FoodReady?

    /// "Navrhnout pro všechny": the food stays the user's own; the owner gets it
    /// to approve into the common catalogue (Nastavení → Návrhy oprav → Nové).
    func suggestNewFood(_ product: FoodProduct) {
        guard !demo, product.canSuggestNew else { return }
        let api = self.api
        // In the background: a refused suggestion (daily limit) must not hold up the food.
        Task.detached { try? await api.suggestNewFood(product) }
        thanks = L10n.tr("Uloženo. Díky, po kontrole ho najdou i ostatní.")
    }

    /// hide: the planned event that leaves the week and the calendar at once;
    /// activity: the done activity that leaves the week, the calendar and the
    /// day. "Vrátit" brings either back with the next load.
    func deleteLater(_ title: String, note: String? = nil, hide eventId: String? = nil, activity: String? = nil, commit: @escaping () async -> Void) {
        if let eventId {
            training?.sessions?.removeAll { $0.eventId == eventId }
            for (day, value) in calendar where value.activities.contains(where: { $0.eventId == eventId }) {
                calendar[day]?.activities.removeAll { $0.eventId == eventId }
            }
        }
        if let activity {
            training?.sessions?.removeAll { $0.id == activity }
            for (day, value) in calendar where value.activities.contains(where: { $0.id == activity }) {
                calendar[day]?.activities.removeAll { $0.id == activity }
            }
            today?.plan.removeAll { $0.session?.id == activity }
        }
        let undo: () async -> Void = eventId == nil && activity == nil ? {} : { [weak self] in
            await self?.refreshTraining()
            await self?.refresh()
        }
        undoToast = PlanToast(title: title, note: note, cancelled: true, undo: undo, commit: commit)
    }
    @ObservationIgnored private var network: NetworkWatch?

    // Today's refresh (AppModel+Loading.swift).
    @ObservationIgnored var announcedRefresh: Task<Void, Never>?
    @ObservationIgnored var announcedSince = Date.distantPast
    /// Bumped by each refresh: a stopped one leaves the pill to the one after it.
    @ObservationIgnored var refreshRound = 0
    @ObservationIgnored var leftAt: Date?
    @ObservationIgnored var refreshing: Set<AppTab> = []

    let api: APIClient
    let auth: AuthService
    /// Passkeys (Data/Passkeys.swift): the sign-in and "Příště přes Face ID".
    @ObservationIgnored let passkeys: PasskeyService

    init(api: APIClient = APIClient(), demo: Bool = false) {
        self.api = api
        self.auth = AuthService(api: api)
        self.passkeys = PasskeyService()
        self.demo = demo
        self.writes = WriteQueue(api: api, load: !demo)
        if demo {
            phase = .signedIn
            today = DemoData.today
            training = DemoData.training
            health = DemoData.health
            food = DemoData.food
            calendar = DemoData.calendarByDate
        } else {
            phase = api.hasSession ? .signedIn : .signedOut
            if phase == .signedIn { loadSaved() }
        }
        // "-tab training" (simulator screenshots) opens another tab first.
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-tab"), i + 1 < args.count {
            tab = ["training": AppTab.training, "food": .food, "health": .health][args[i + 1]] ?? .today
        }
        // "-open readiness" (the website's screenshots) opens a detail as its link
        // would, without the system's "Open in Aurin?" question that simctl openurl brings.
        if let i = args.firstIndex(of: "-open"), i + 1 < args.count,
           let url = URL(string: "aurin://open/\(args[i + 1])") {
            handle(url)
        }
        // The network back: what waited goes out and the screens load again.
        if !demo {
            network = NetworkWatch { [weak self] in await self?.networkBack() }
        }
        // After every stored property is set: the closure captures self.
        api.onUpdateRequired = { [weak self] in
            Task { @MainActor in self?.updateRequired = true }
        }
        api.onSubscriptionRequired = { [weak self] in
            Task { @MainActor in if let self { Paywall.present(self) } }
        }
        api.onHealthPaused = { [weak self] in
            Task { @MainActor in if let self, !self.demo, self.phase == .signedIn { self.notePaused(true) } }
        }
        // The server took no health data (no consent yet): checkSetup asks for it.
        api.onHealthConsentRequired = { [weak self] in
            Task { @MainActor in if let self, !self.demo, self.phase == .signedIn, !self.needsSetup { await self.checkSetup() } }
        }
        if !demo {
            connectWrites()
            Self.live = self
            // Water from Siri, Shortcuts or the Voda control goes out now, not on the next refresh.
            PendingDrinks.sendNow = { [weak self] in _ = await self?.writes.send(reloadToday: true) }
            // The sign-in ran out while the app was closed (SessionKeychain drops
            // an expired one at launch): the widgets, the watch and the lock screen
            // still show that account, so the same clean-up as an expiry in use runs.
            if phase == .signedOut, let host = api.baseURL.host(), SessionKeychain.ranOut(host) {
                signOut(expired: true)
            }
            // A sign-out that had no signal ends its session on the server now.
            let client = api
            Task { await client.endLeftSession() }
        }
    }

    /// The signed-in app's model, for Siri and Shortcuts (SiriShortcuts.swift),
    /// which run in the app's process but outside its views.
    static weak var live: AppModel?


    /// Notes whether a refresh reached the server; true when the error was a
    /// missing connection and saved data is on screen instead.
    nonisolated static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if let url = error as? URLError, url.code == .cancelled { return true }
        return (error as NSError).domain == NSURLErrorDomain && (error as NSError).code == NSURLErrorCancelled
    }

    func noteConnection(_ error: Error?) -> Bool {
        let lost = error.map(Outbox.isNoConnection) ?? false
        offline = lost
        return lost
    }

    func path(_ tab: AppTab) -> Binding<[AppRoute]> {
        Binding(get: { self.paths[tab] ?? [] }, set: { self.paths[tab] = $0 })
    }

    /// A detail on top of the current tab's screens.
    /// The day whose Daily target was opened: Food can show another day than `food`.
    @ObservationIgnored var targetDay: FoodSnapshot?

    /// Choose a plan opens straight on its races ("Choose another race").
    @ObservationIgnored var choosingRace = false

    func push(_ route: AppRoute) {
        paths[tab, default: []].append(route)
    }

    /// Opens a detail on its own tab (widgets, notifications, links).
    func open(_ route: AppRoute) {
        tab = route.tab
        paths[route.tab] = [route]
    }

    /// A planned session by its id (Spotlight): its detail, or Training when
    /// it is no longer in the week.
    func openPlanned(_ id: String) {
        if let session = training?.sessions?.first(where: { $0.id == id }) {
            open(session.sport == "strength" ? .gym(session.date) : .planned(session))
        } else {
            tab = .training
            paths[.training] = []
        }
    }

    func handle(_ url: URL) {
        // The Coach and Aurin Age widgets without Pro: "Unlock with Pro" opens the offer.
        if AppRoute.schemes.contains(url.scheme ?? ""), url.host() == "open", url.pathComponents.filter({ $0 != "/" }) == ["pro"] {
            // Pro already: Today, never the offer.
            guard !ProStore.shared.entitled else {
                tab = .today
                paths[.today] = []
                return
            }
            // After launch the window may not be up yet.
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(400))
                Paywall.present(self)
            }
            return
        }
        if let route = AppRoute(url: url) {
            open(route)
        } else if let tab = TabLink.tab(url) {
            self.tab = tab
            paths[tab] = []
        }
    }


    /// Connects a data source; the event says how it went ("intervals",
    /// "google-cancelled", "intervals-failed"…), nil when the sheet was closed.
    func connect(provider: String) async throws -> String? {
        do { return try await auth.connect(provider: provider) } catch is CancellationError { return nil }
    }

    func showDemo() {
        demo = true
        today = DemoData.today
        training = DemoData.training
        health = DemoData.health
        food = DemoData.food
        calendar = DemoData.calendarByDate
        phase = .signedIn
    }


    /// Loads the calendar days that are not here yet (all of them with force).
    func loadCalendar(from start: String, to end: String, force: Bool = false) async {
        let days = ISODay.range(start, end)
        guard force || days.contains(where: { calendar[$0] == nil }) else { return }
        if demo { return }
        guard phase == .signedIn else { return }
        let account = scope
        do {
            let result = try await api.trainingCalendar(start: start, end: end)
            guard stillSignedIn(account) else { return }
            for day in result.days { calendar[day.date] = day }
        } catch {
            // Without signal the days already here stay; anything else is said,
            // not left as an empty calendar (the request is in ErrorLog).
            if Self.isCancellation(error) || Outbox.isNoConnection(error) || (error as? APIError) == .unauthorized { return }
            notice = error.localizedDescription
        }
    }

    /// A past day's strain for Training's Námaha: the week's days come with the
    /// training answer, an older day from Today of that day, once.
    /// again: once more with Today's load, so a workout that came later counts.
    func loadPastStrain(_ date: String, again: Bool = false) async {
        guard !demo, phase == .signedIn, again || pastStrain[date] == nil else { return }
        let account = scope
        guard let snapshot = try? await api.today(date: date), snapshot.date == date, stillSignedIn(account) else { return }
        pastStrain[date] = snapshot.strain.score ?? 0
    }

    func loadWeekRecalc() async {
        guard !demo, phase == .signedIn else { return }
        let account = scope
        guard let answer = try? await api.weekRecalc(), stillSignedIn(account) else { return }
        weekRecalc = answer.recalc
    }

    nonisolated static func localDate(_ date: Date) -> String {
        DateFormatters.iso().string(from: date)
    }

    nonisolated static func shift(_ isoDate: String, by days: Int) -> String? {
        let utc = TimeZone(identifier: "UTC")!
        let f = DateFormatters.iso(timeZone: utc)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = utc
        guard let d = f.date(from: isoDate), let moved = calendar.date(byAdding: .day, value: days, to: d) else { return nil }
        return f.string(from: moved)
    }

    /// The Monday of a yyyy-MM-dd day's week.
    nonisolated static func monday(of isoDate: String) -> String {
        let utc = TimeZone(identifier: "UTC")!
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = utc
        guard let d = DateFormatters.iso(timeZone: utc).date(from: isoDate) else { return isoDate }
        // Sunday is 1, Monday 2.
        let back = (calendar.component(.weekday, from: d) + 5) % 7
        return shift(isoDate, by: -back) ?? isoDate
    }
}

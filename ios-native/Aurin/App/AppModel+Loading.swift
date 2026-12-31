import Foundation

// Loading the screens: Today with the Apple Health sync, the other tabs,
// other days and the days around them. The data lives in the screen stores
// (ScreenStore.swift); what each sign-in started ends with it (AccountScope).
extension AppModel {
    /// The screens as they were last time, until the server answers.
    func loadSaved() {
        let decoder = JSONDecoder()
        if let data = OutboxStore.savedSnapshot("today"), let value = try? decoder.decode(TodaySnapshot.self, from: data) {
            todayScreen.show(value, data: data)
        }
        if let data = OutboxStore.savedSnapshot("food"), let value = try? decoder.decode(FoodSnapshot.self, from: data) {
            foodScreen.show(value, data: data)
        }
        applyOutbox()
        // Training and Health are not on the first screen: read off the main
        // thread, and only where the server has not answered meanwhile.
        let round = scope
        scope.task {
            let saved = await Task.detached(priority: .userInitiated) {
                SavedScreens(training: SnapshotCache.load(TrainingSnapshot.self, key: "training")?.value,
                             health: SnapshotCache.load(HealthSnapshot.self, key: "health")?.value)
            }.value
            guard self.stillSignedIn(round) else { return }
            // Only today's copy: yesterday's Training called its own day "today"
            // until the server answered (Tapwright pass 2026-11-19).
            let day = Self.localDate(Date())
            if self.training == nil, saved.training?.date == day { self.training = saved.training }
            if self.health == nil, self.selectedDate == nil, saved.health?.date == day { self.health = saved.health }
        }
        dropPastDay()
        Task.detached(priority: .utility) { SnapshotCache.prune(today: AppModel.localDate(Date())) }
    }

    /// Past midnight the screens kept in memory or saved on the phone are
    /// yesterday's: they go, so no tab shows yesterday's activity, strain or
    /// night under today's date while today loads (Tapwright pass 2026-11-19:
    /// Today on Thursday afternoon showed Wednesday's walks). Training is
    /// always today; the others only while today is the day on screen.
    func dropPastDay() {
        guard !demo else { return }
        let day = Self.localDate(Date())
        if let value = training, value.date != day { training = nil }
        guard selectedDate == nil else { return }
        if let value = today, value.date != day { todayScreen.clear() }
        if let value = food, value.date != day { foodScreen.clear() }
        if let value = health, value.date != day { health = nil }
    }

    /// announce: the app was opened or pulled down, so the pill says it syncs.
    func refresh(announce: Bool = false) async {
        guard !demo, phase == .signedIn else { return }
        // The app opened or pulled down while a refresh runs (the app came
        // back as Today first loaded): that one brings the same data. A write
        // (refresh() without announce) still loads again after it.
        guard announce else { return await performRefresh(announce: false) }
        if let running = announcedRefresh { return await running.value }
        let task = scope.task { await self.performRefresh(announce: true) }
        announcedRefresh = task
        announcedSince = Date()
        // Leaving the app mid-sync: it goes on for the time iOS gives, then stops.
        let background = FinishInBackground("Today") { [weak self] in self?.dropRefresh() }
        defer { background.end() }
        await task.value
        if announcedRefresh == task { announcedRefresh = nil }
    }

    /// The app went to the background (RootView).
    func left() { leftAt = Date() }

    /// Back in the app (RootView). After more than the half minute iOS lets
    /// work go on, what was on its way then stayed frozen mid-request: the
    /// open does not wait for it but syncs anew.
    func cameBack() {
        guard let leftAt else { return }
        self.leftAt = nil
        guard Date().timeIntervalSince(leftAt) > 25 else { return }
        if announcedRefresh != nil, announcedSince < leftAt { dropRefresh() }
        AppleHealth.shared.dropFrozen(left: leftAt)
    }

    func dropRefresh() {
        announcedRefresh?.cancel()
        announcedRefresh = nil
    }

    func performRefresh(announce: Bool) async {
        refreshRound += 1
        let round = refreshRound
        let account = scope
        loading = true
        defer { if round == refreshRound { loading = false } }
        if announce { syncStatus = .syncing }
        if Self.accountUnconfirmed { await loadAccountInitial() }
        // The Apple Health sync, the waiting writes and the free time from the
        // iPhone calendar start together (Today audit point 39): the saved Today
        // is on screen meanwhile. Today waits for the writes and the free time
        // (Aktivita dne is made from it), not for the sync to start after them.
        let calendarClient = api
        async let calendarSent: Void = CalendarTime.shared.send(api: calendarClient)
        let health = AppleHealth.shared
        await recheckConsent()
        // Until a late-morning sync, last night and the morning's HRV from the
        // watch go out before Today is computed, waiting at most 8 s. Later in
        // the day (or after those 8 s) Today loads alongside the sync and again
        // only when it brought something new.
        let client = api
        var sync: Task<AppleHealth.SyncOutcome, Never>? = Task { await health.run(api: client) }
        let wrote = await sendOutbox()
        await calendarSent
        // The planned workouts into the iPhone calendar, alongside Today.
        let mirror = api
        Task { await CalendarTime.shared.mirror(api: mirror) }
        var changed = false
        if !health.hasMorningData, let task = sync, let outcome = await Self.outcome(of: task, within: 8) {
            changed = outcome.changed
            sync = nil
        }
        do {
            try await loadToday(onlyIfChanged: true)
            // The day is on screen: the arrows and swipes work again.
            loading = false
            if let sync, await sync.value.changed { changed = true; try? await loadToday(onlyIfChanged: true) }
            // New nights or workouts reach the other tabs too: the sleep
            // detail opened from Today, Training's day, Food's calories.
            if changed { followOtherTabs() }
            scope.task { await self.followWeek() }
            async let status = try? api.athleteStatus()
            if !aiConsentLoaded { scope.task { await self.loadAIConsent() } }
            if selectedDate == nil, let today {
                // Muscles and older days' strain follow new workouts too; with
                // nothing new from Health or the outbox they stay as loaded.
                if (changed || wrote), !pastStrain.isEmpty { let days = Array(pastStrain.keys); scope.task { for day in days { await self.loadPastStrain(day, again: true) } } }
                if muscleFatigue != nil, musclesStale { scope.task { await self.loadMuscles() } }
                async let cycle: Void = loadCycle()
                await Reminders.reschedule(from: today)
                WidgetBridge.update(today)
                let client = api
                scope.task { await WidgetBridge.followWeek(today, api: client) }
                // Yesterday's screens wait until the coach's cards have asked, so they do
                // not queue in the account's database with them (report 2026-11-12).
                prefetchAround(Self.localDate(Date()), after: .seconds(10))
                // Training has no copy of today on the phone yet (the first open of
                // the day): loaded shortly after Today, so its tab opens without
                // a spinner (device test 604: 0.8 s on the first visit).
                if training == nil { scope.task(priority: .utility) { try? await Task.sleep(for: .seconds(2)); await self.refreshIfStale(.training) } }
                // Food and Health the same way: their copy from yesterday goes at
                // midnight (dropPastDay), so the first visit of the day waited on
                // a spinner (device test 611: 0.5 s from Training to Food and on to Health).
                if food == nil { scope.task(priority: .utility) { try? await Task.sleep(for: .seconds(3)); await self.refreshIfStale(.food) } }
                if health == nil { scope.task(priority: .utility) { try? await Task.sleep(for: .seconds(4)); await self.refreshIfStale(.health) } }
                await cycle
            }
            if let status = await status, stillSignedIn(account) { athleteStatus = status }
            if syncStatus == .syncing { finishSync(.done) }
        } catch APIError.unauthorized {
            syncStatus = nil
            signOut(expired: true)
        } catch {
            // Without signal the saved screen stays; an error only without one.
            // A request cut short (a newer load of the same data, a closed screen) is no error.
            if Self.isCancellation(error) { if round == refreshRound, syncStatus == .syncing { syncStatus = nil }; return }
            let lost = noteConnection(error)
            if !(lost && today != nil) { errorMessage = error.localizedDescription }
            // Offline has its own note; the pill takes a failed sync.
            if syncStatus == .syncing {
                finishSync(lost ? nil : .failed)
            } else if !lost && today != nil {
                notice = error.localizedDescription
            }
            // "Bez připojení" alone hides that a Wi-Fi wants a sign-in: say so.
            if lost, (error as? URLError)?.code == .secureConnectionFailed { notice = error.localizedDescription }
        }
    }

    /// What the sync did if it ends within `seconds`; nil when it takes longer
    /// (it goes on, only this wait ends).
    private static func outcome(of task: Task<AppleHealth.SyncOutcome, Never>, within seconds: Double) async -> AppleHealth.SyncOutcome? {
        let once = FirstAnswer()
        return await withCheckedContinuation { continuation in
            Task { @MainActor in
                let value = await task.value
                if once.take() { continuation.resume(returning: value) }
            }
            Task { @MainActor in
                try? await Task.sleep(for: .seconds(seconds))
                if once.take() { continuation.resume(returning: nil) }
            }
        }
    }

    /// Returns once Today is not loading (at most 15 s): the coach's cards ask
    /// after it, not alongside, so their requests do not queue in the database with it.
    func afterTodayLoads() async {
        for _ in 0..<60 where loading {
            try? await Task.sleep(for: .milliseconds(250))
            if Task.isCancelled { return }
        }
    }

    /// Today of the shown day from the server, with the waiting writes over it.
    /// onlyIfChanged (opening the app): the coach's cards ask again only when
    /// the answer differs, or ten minutes on (the forecast, a choice made on
    /// another device). Pulling down, a write or a setting always asks them again.
    /// followFood false: a load Food asked for (its goals were newer), which
    /// does not send Food to load again.
    func loadToday(onlyIfChanged: Bool = false, followFood: Bool = true) async throws {
        let settled = todayScreen.settlingIds
        let day = selectedDate
        let account = scope
        let (snapshot, data) = try await api.todayData(date: day)
        // Signed out meanwhile: the answer belongs to no one on screen.
        guard stillSignedIn(account) else { throw CancellationError() }
        // Another day was chosen meanwhile: its own load shows it.
        guard selectedDate == day else { return }
        // The same answer again (back in the app, pulled down): Today is not drawn anew.
        let same = todayScreen.base == data
        todayScreen.show(snapshot, data: data, settled: settled)
        fetched[.today] = (Date(), shownDay)
        // One set of goals on every screen (617 #3): Food catches up when Today moved them.
        if followFood, foodGoalsBehind(snapshot) { Task { await catchUpFood() } }
        if !(onlyIfChanged && same && Date().timeIntervalSince(coachAskedAt) < 600) {
            dataRevision += 1
            todayRevision += 1
            coachAskedAt = Date()
        }
        applyOutbox()
        errorMessage = nil
        _ = noteConnection(nil)
        cacheTodaysGym()
    }

    /// A gym workout planned today: its plan kept on the phone now, while there
    /// is signal, so Training mode opens it in a gym without any. Once a day
    /// (one light request); Training mode and every save keep the copy fresh after.
    private func cacheTodaysGym() {
        let date = Self.localDate(Date())
        guard !demo, selectedDate == nil, let today, GymDayCache.load(date: date) == nil,
              TodayCoachAction.planned(today).contains(where: { $0.sport == "strength" }) else { return }
        Task { _ = try? await gymDay(date: date) }
    }

    /// Today again after a meal or drink went out: without the Apple Health
    /// sync, the cycle and the athlete status, which a meal does not change.
    func reloadToday() async {
        guard !demo, phase == .signedIn else { return }
        do {
            try await loadToday()
            if selectedDate == nil, let today {
                await Reminders.reschedule(from: today)
                WidgetBridge.update(today)
            }
        } catch APIError.unauthorized {
            signOut(expired: true)
        } catch {
            // The write stays drawn over the screen; the next load brings it.
        }
    }

    /// "Synchronizováno" goes away after 3 seconds; a failure stays until tapped.
    func finishSync(_ status: SyncStatus?) {
        syncStatus = status
        guard status == .done else { return }
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(3))
            if syncStatus == .done { syncStatus = nil }
        }
    }

    /// A tap on the failed pill: try again, or put it away.
    func dismissSyncFailure() { if syncStatus == .failed { syncStatus = nil } }

    /// A tab's data again unless it came from the server in the last 5 minutes
    /// for the same day. Without this a tab kept the copy saved on the phone
    /// (yesterday's night on Health while Today already had last night).
    func refreshIfStale(_ tab: AppTab) async {
        guard !demo, phase == .signedIn, !refreshing.contains(tab) else { return }
        // Today is already loading (the app came back): no second request.
        if tab == .today && loading { return }
        // A coming day is Food's only: Today and Health go back to today.
        if tab != .food && tab != .training && showsFutureDay { selectedDate = nil }
        let day = tab == .training ? Self.localDate(Date()) : shownDay
        if fresh(tab, day: day) { return }
        refreshing.insert(tab)
        let background = FinishInBackground("Refresh")
        defer { refreshing.remove(tab); background.end() }
        switch tab {
        case .today: await refresh(announce: true)
        case .training: await refreshTraining()
        case .health: await refreshHealth()
        case .food: await refreshFood()
        }
    }

    /// Apple Health sent something new while the app is open: Today and the
    /// tabs already opened load again.
    func followNewHealthData() async {
        guard !demo, phase == .signedIn, !loading else { return }
        try? await loadToday(onlyIfChanged: true)
        followOtherTabs()
    }

    /// Health, Training and Food after new data: all marked stale, only what is
    /// on screen (the open tab and the details open on it) loads now; the rest
    /// loads when its tab opens (refreshIfStale). Before, every new batch from
    /// Apple Health loaded all three (review 2026-11-24 point 4).
    private func followOtherTabs() {
        for tab in [AppTab.health, .training, .food] { fetched[tab] = nil }
        dropSeries()
        let shown = Set([tab] + (paths[tab] ?? []).map(\.tab))
        if shown.contains(.health), health != nil { scope.task { await self.refreshHealth() } }
        if shown.contains(.training), training != nil { scope.task { await self.refreshTraining() } }
        if shown.contains(.food), food != nil { scope.task { await self.refreshFood() } }
    }

    /// The kept detail charts go; a series on its way is not kept either.
    func dropSeries() {
        seriesCache = [:]
        seriesRound += 1
    }

    /// A Health detail's chart series. Opening the same detail again (or another
    /// period and back) within 10 minutes of the same day takes the copy from
    /// memory instead of asking the server each time (review 2026-11-24 point 20);
    /// new data (followOtherTabs) and every Health load drop the copies.
    func healthSeries(metric: String, period: ChartPeriod) async -> HealthSeries? {
        let key = metric + ":" + period.key, day = Self.localDate(Date()), account = scope, round = seriesRound
        if let kept = seriesCache[key], kept.scope === account, kept.day == day, Date().timeIntervalSince(kept.at) < 600 { return kept.series }
        guard let series = try? await api.healthSeries(metric: metric, period: period), stillSignedIn(account) else { return nil }
        // Dropped meanwhile (new data): this answer is shown but not kept.
        if round == seriesRound { seriesCache[key] = (Date(), day, account, series) }
        return series
    }

    /// The tab's data came from the server in the last 5 minutes, for this day.
    func fresh(_ tab: AppTab, day: String) -> Bool {
        guard let last = fetched[tab] else { return false }
        return last.day == day && Date().timeIntervalSince(last.at) < 300
    }

    /// Back in the app (RootView): Today again by the rule of refreshIfStale,
    /// and after a time without signal. What waited for signal (and water added
    /// from the widget) goes out either way.
    func refreshOnReturn() async {
        guard !demo, phase == .signedIn else { return }
        dropPastDay()
        // Google Health may have been disconnected meanwhile: then Apple Health gets the food, weight and workouts again.
        scope.task { await self.loadGoogleSync() }
        if !offline && fresh(.today, day: shownDay) {
            await sendOutbox(reloadToday: true)
        } else {
            await refresh(announce: true)
        }
    }

    /// The morning check-in on Today. It lowers the readiness, so Today loads
    /// again; without signal the answer waits in the outbox (a newer one
    /// replaces it) and Today follows once it went out.
    func setMorningCheckin(_ feeling: String?) async throws {
        guard !demo, let today else { return }
        guard try await deliver(APIClient.morningCheckinItem(feeling, date: today.date)) else { return }
        await refresh()
        if health != nil { await refreshHealth() }
    }

    /// A new Stav sportovce. The coach and the plans follow it, so Today and
    /// Training load again.
    func setAthleteStatus(_ status: String, until: String?, note: String?, cancel: [String] = []) async throws {
        guard !demo else { athleteStatus = AthleteStatus(status: status, note: note, statusUntil: until); today = DemoData.today(status: status); return }
        athleteStatus = try await api.setAthleteStatus(status, until: until, note: note, cancel: cancel)
        // The week never takes food off a sick or injured athlete.
        WeekTarget.keep(WeekTarget.withoutCuts(WeekTarget.header() ?? ""))
        weekBehind = true
        await refresh()
        if training != nil { await refreshTraining() }
    }

    /// What the server writes to Google Health, so Apple Health does not
    /// carry the same food, weight or workout there a second time. Then other
    /// apps' workouts due in Apple Health (Tréninky z jiných aplikací).
    func loadGoogleSync() async {
        guard !demo, phase == .signedIn else { return }
        if let google = try? await api.syncOverview().destinations.first(where: { $0.id == "google" }) {
            AppleHealthExport.shared.setGoogle(google)
        }
        // Its own task: the app's start does not wait for the writes.
        let api = api
        Task { await AppleHealthExport.shared.writeForwarded(api: api) }
        Task { await AppleHealthExport.shared.writeOthers(api: api) }
    }

    /// Every tab again, e.g. after a change of language (the server's texts).
    func refreshAll() async {
        fetched = [:]
        await refresh()
        if training != nil { await refreshTraining() }
        if health != nil { await refreshHealth() }
        if food != nil { await refreshFood() }
    }

    static var gymListsFetched = false

    func refreshTraining() async {
        guard !demo, phase == .signedIn else { return }
        let account = scope
        do {
            let value = try await api.training()
            guard stillSignedIn(account) else { return }
            training = value
            // The gym's exercise and equipment lists, once a launch in the
            // background: Settings > Exercises and the gym screens open at once.
            if !Self.gymListsFetched {
                Self.gymListsFetched = true
                let api = api
                Task { _ = try? await api.gymExercises(); _ = try? await api.gymEquipment() }
            }
            WatchBridge.shared.update(value)
            WidgetBridge.update(training: value)
            fetched[.training] = (Date(), Self.localDate(Date()))
            dataRevision += 1
            trainingError = nil
            _ = noteConnection(nil)
            // The calendar too: loadCalendar alone fetches only missing days, so a
            // moved or deleted session, or a new activity, stayed as it was.
            let today = Self.localDate(Date())
            await loadCalendar(from: ISODay.shift(today, -14), to: ISODay.shift(today, 28), force: true)
            // A workout planned or moved anywhere reaches the iPhone calendar at once.
            let client = api
            Task { await CalendarTime.shared.mirror(api: client, force: true) }
        } catch APIError.unauthorized {
            signOut(expired: true)
        } catch {
            // A request cut short (a newer load of the same data, a closed screen) is no error.
            if Self.isCancellation(error) { return }
            let lost = noteConnection(error)
            if !(lost && training != nil) { trainingError = error.localizedDescription }
            if !lost && training != nil { notice = error.localizedDescription }
        }
    }

    /// The snapshot shows at once; the Apple Health sync runs alongside and
    /// the snapshot loads again only when the sync brought something new.
    func refreshHealth() async {
        guard !demo, phase == .signedIn else { return }
        let client = api
        let sync = Task { await AppleHealth.shared.run(api: client) }
        await loadHealthSnapshot()
        if await sync.value.changed { await loadHealthSnapshot() }
    }

    private func loadHealthSnapshot() async {
        do {
            let day = selectedDate, account = scope
            let value = try await api.health(date: day)
            guard stillSignedIn(account), selectedDate == day else { return }
            health = value
            fetched[.health] = (Date(), shownDay)
            // The detail charts follow the screen's data (pull to refresh, a new sync).
            dropSeries()
            // The 90 days of resting HR and HRV for the Apple Watch app.
            if day == nil { WatchBridge.shared.update(value) }
            dataRevision += 1
            healthError = nil
            _ = noteConnection(nil)
        } catch APIError.unauthorized {
            signOut(expired: true)
        } catch {
            // A request cut short (a newer load of the same data, a closed screen) is no error.
            if Self.isCancellation(error) { return }
            let lost = noteConnection(error)
            if !(lost && health != nil) { healthError = error.localizedDescription }
            if !lost && health != nil { notice = error.localizedDescription }
        }
    }

    /// Food again when Today brought other goals. A Food load already on its
    /// way (tab opened, new Apple Health data) is awaited first and Food loads
    /// again only if it still differs: before, both went out at once (review
    /// 2026-11-24 point 15).
    func catchUpFood() async {
        if let running = foodLoad { await running.value }
        guard let today, foodGoalsBehind(today) else { return }
        await refreshFood()
    }

    func refreshFood() async {
        guard !demo, phase == .signedIn else { return }
        let task = Task { await loadFood() }
        foodLoad = task
        // A closed screen still cuts its own load short, as before.
        await withTaskCancellationHandler { await task.value } onCancel: { task.cancel() }
        if foodLoad == task { foodLoad = nil }
    }

    private func loadFood() async {
        let settled = foodScreen.settlingIds
        do {
            let day = selectedDate, account = scope
            let (snapshot, data) = try await api.foodData(date: day)
            guard stillSignedIn(account), selectedDate == day else { return }
            foodScreen.show(snapshot, data: data, settled: settled)
            // The meal nudges ask only about meals not logged yet (Reminders).
            Reminders.noteLoggedMeals(snapshot)
            WatchBridge.shared.update(snapshot)
            // The day's food and water to Apple Health when switched on in Zdroje dat (Aurin posílá).
            Task { await AppleHealthExport.shared.saveFoodDay(snapshot) }
            fetched[.food] = (Date(), shownDay)
            dataRevision += 1
            applyOutbox()
            foodError = nil
            // The other way round too (retest 618 R1): Food's answer is newer and
            // its goals differ, so Today and Settings catch up with it once.
            if let today, foodGoalsBehind(today) { Task { try? await loadToday(onlyIfChanged: true, followFood: false) } }
            _ = noteConnection(nil)
        } catch APIError.unauthorized {
            signOut(expired: true)
        } catch {
            // A request cut short (a newer load of the same data, a closed screen) is no error.
            if Self.isCancellation(error) { return }
            let lost = noteConnection(error)
            if !(lost && food != nil) { foodError = error.localizedDescription }
            if !lost && food != nil { notice = error.localizedDescription }
        }
    }


    /// One day back or forward from the day on screen; forward stops at today,
    /// on Food (ahead) two weeks later. saved: the day as a swipe drew it beside.
    func showDay(offset: Int, ahead: Bool = false, saved page: DayPage? = nil) async {
        let todayDate = Self.localDate(Date())
        guard !demo, let date = Self.shift(selectedDate ?? todayDate, by: offset) else { return }
        if date > todayDate {
            guard ahead, let last = Self.shift(todayDate, by: Self.foodDaysAhead), date <= last else { return }
            selectedDate = date
            // The day as last seen (or loaded ahead) at once, as on the days before.
            showSaved(date, page: page?.date == date ? page : nil)
            await refreshFood()
            if selectedDate == date, foodError == nil { prefetchFoodAhead(date) }
            return
        }
        selectedDate = date == todayDate ? nil : date
        showSaved(selectedDate, page: page?.date == date ? page : nil)
        await refreshDay()
    }

    /// A day picked in Today's week strip; today or earlier.
    func showDate(_ date: String) async {
        let todayDate = Self.localDate(Date())
        guard !demo, date <= todayDate, date != (selectedDate ?? todayDate) else { return }
        selectedDate = date == todayDate ? nil : date
        showSaved(selectedDate)
        await refreshDay()
    }

    func showToday() async {
        guard selectedDate != nil else { return }
        selectedDate = nil
        showSaved(nil)
        await refreshDay()
    }

    /// The day changed: Today, and Food and Health when they were opened.
    func refreshDay() async {
        if let date = selectedDate {
            await loadOtherDay(date)
            return
        }
        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.refresh() }
            if food != nil { group.addTask { await self.refreshFood() } }
            if health != nil { group.addTask { await self.refreshHealth() } }
        }
    }

    /// The saved copy of a day (SnapshotCache), on screen at once while the
    /// day loads; without one the screens keep the day before until it comes.
    /// page: the same copy, read already for the swipe (DayPage.saved).
    func showSaved(_ date: String?, page: DayPage? = nil) {
        if let page {
            if let value = page.today, let data = page.todayData { todayScreen.show(value, data: data) }
            if food != nil, let value = page.food, let data = page.foodData { foodScreen.show(value, data: data) }
            if health != nil, let value = page.health { health = value }
            applyOutbox()
            return
        }
        let decoder = JSONDecoder()
        // Only a copy of this very day: today's ("food") is yesterday's after midnight.
        let day = date ?? Self.localDate(Date())
        if let saved = SnapshotCache.data(key: SnapshotCache.dayKey("today", date)),
           let value = try? decoder.decode(TodaySnapshot.self, from: saved.data), value.date == day {
            todayScreen.show(value, data: saved.data)
        }
        if food != nil, let saved = SnapshotCache.data(key: SnapshotCache.dayKey("food", date)),
           let value = try? decoder.decode(FoodSnapshot.self, from: saved.data), value.date == day {
            foodScreen.show(value, data: saved.data)
        }
        if health != nil, let saved = SnapshotCache.data(key: SnapshotCache.dayKey("health", date)),
           let value = try? decoder.decode(HealthSnapshot.self, from: saved.data), value.date == day {
            health = value
        }
        applyOutbox()
    }

    /// Another day than today: its Today, Food and Health from the server at
    /// once, without the Apple Health sync, the waiting writes and the
    /// athlete status, which belong to today. The arrows stay free: a newer
    /// day chosen meanwhile wins and this answer is dropped.
    func loadOtherDay(_ date: String) async {
        guard !demo, phase == .signedIn else { return }
        let wantFood = food != nil, wantHealth = health != nil
        let settledToday = todayScreen.settlingIds, settledFood = foodScreen.settlingIds
        let api = api
        async let todayAnswer: Result<(TodaySnapshot, Data), Error> = Self.attempt { try await api.todayData(date: date) }
        async let foodAnswer: Result<(FoodSnapshot, Data), Error>? = wantFood ? Self.attempt { try await api.foodData(date: date) } : nil
        async let healthAnswer: Result<HealthSnapshot, Error>? = wantHealth ? Self.attempt { try await api.health(date: date) } : nil
        let account = scope
        let (t, f, h) = await (todayAnswer, foodAnswer, healthAnswer)
        guard stillSignedIn(account), selectedDate == date else { return }
        var failure: Error?
        switch t {
        case .success(let (snapshot, data)):
            todayScreen.show(snapshot, data: data, settled: settledToday)
            fetched[.today] = (Date(), date)
        case .failure(let error): failure = error
        }
        if case .success(let (snapshot, data))? = f {
            foodScreen.show(snapshot, data: data, settled: settledFood)
            Reminders.noteLoggedMeals(snapshot)
            WatchBridge.shared.update(snapshot)
            fetched[.food] = (Date(), date)
            Task { await AppleHealthExport.shared.saveFoodDay(snapshot) }
        }
        if case .success(let value)? = h {
            health = value
            fetched[.health] = (Date(), date)
        }
        // Food or Health alone did not load: said too, not only Today's failure,
        // or the tab keeps another day without a word.
        if failure == nil, case .failure(let error)? = f { failure = error }
        if failure == nil, case .failure(let error)? = h { failure = error }
        dataRevision += 1
        applyOutbox()
        guard let failure else {
            errorMessage = nil
            _ = noteConnection(nil)
            prefetchAround(date)
            return
        }
        if (failure as? APIError) == .unauthorized { signOut(expired: true); return }
        if Self.isCancellation(failure) { return }
        // Without signal the saved day stays on screen; an error only without one.
        let lost = noteConnection(failure)
        if !lost { notice = failure.localizedDescription }
    }

    nonisolated private static func attempt<T>(_ body: () async throws -> T) async -> Result<T, Error> {
        do { return .success(try await body()) } catch { return .failure(error) }
    }

    /// The days before and after the one on screen kept on the phone in
    /// advance (each at most once an hour), with Food and Health when they
    /// were opened, so the next swipe or arrow opens at once.
    /// after: a pause first (opening the app, while the coach's cards ask).
    func prefetchAround(_ date: String, after pause: Duration = .zero) {
        let todayDate = Self.localDate(Date())
        let wantFood = food != nil, wantHealth = health != nil
        let api = api
        if wantFood { prefetchFoodAhead(date) }
        for offset in [-1, 1] {
            // Today itself is always loaded; later days have no Today or Health.
            guard let day = Self.shift(date, by: offset), day < todayDate else { continue }
            func stale(_ screen: String) -> Bool {
                guard let saved = SnapshotCache.savedAt(key: SnapshotCache.dayKey(screen, day)) else { return true }
                return Date().timeIntervalSince(saved) >= 3600
            }
            let today = stale("today"), food = wantFood && stale("food"), health = wantHealth && stale("health")
            guard today || food || health else { continue }
            scope.task(priority: .utility) {
                if pause > .zero { try? await Task.sleep(for: pause) }
                if Task.isCancelled { return }
                if today { _ = try? await api.todayData(date: day) }
                if food { _ = try? await api.foodData(date: day) }
                if health { _ = try? await api.health(date: day) }
            }
        }
    }

    /// A past day's food for "Jako včera": the phone's copy, or the server's
    /// answer (kept for next time). A copy saved before that day was over may
    /// be the empty plan of a day loaded ahead, so it does not count.
    func foodOfPastDay(_ date: String) async -> FoodSnapshot? {
        guard !demo, phase == .signedIn else { return nil }
        if let saved = SnapshotCache.data(key: SnapshotCache.dayKey("food", date)), saved.savedAt >= Calendar.current.startOfDay(for: Date()),
           let value = try? JSONDecoder().decode(FoodSnapshot.self, from: saved.data), value.date == date { return value }
        let account = scope
        guard let (value, _) = try? await api.foodData(date: date), stillSignedIn(account), value.date == date else { return nil }
        return value
    }

    /// Food's days ahead beside the one on screen (each at most once an hour),
    /// so the next arrow or swipe forward opens at once too.
    func prefetchFoodAhead(_ date: String) {
        let todayDate = Self.localDate(Date())
        guard let last = Self.shift(todayDate, by: Self.foodDaysAhead) else { return }
        let api = api
        for offset in [-1, 1] {
            guard let day = Self.shift(date, by: offset), day > todayDate, day <= last else { continue }
            if let saved = SnapshotCache.savedAt(key: SnapshotCache.dayKey("food", day)),
               Date().timeIntervalSince(saved) < 3600 { continue }
            scope.task(priority: .utility) { _ = try? await api.foodData(date: day) }
        }
    }
}

/// The first of two racing waits answers; the other one finds it taken.
@MainActor
final class FirstAnswer {
    private var taken = false
    func take() -> Bool {
        guard !taken else { return false }
        taken = true
        return true
    }
}

/// Training and Health read from disk off the main thread (AppModel.loadSaved);
/// read once, then handed over.
final class SavedScreens: @unchecked Sendable {
    let training: TrainingSnapshot?
    let health: HealthSnapshot?
    init(training: TrainingSnapshot?, health: HealthSnapshot?) {
        self.training = training
        self.health = health
    }
}

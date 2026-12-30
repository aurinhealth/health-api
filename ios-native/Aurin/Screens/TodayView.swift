import SwiftUI

struct TodayView: View {
    @Environment(AppModel.self) private var model
    var openSettings: () -> Void = {}
    var openCoach: () -> Void = {}
    /// The coach on the week's summary and proposal.
    var openCoachWeek: () -> Void = {}
    var openCoachChat: (Int) -> Void = { _ in }
    /// Sdílet: the day, a workout or the day's food as an image.
    @State private var sharing = false
    /// The free week once after the setup (SetupProOffer), when Today has loaded.
    @State private var proOffer = false
    @State private var welcome: WelcomeBack?
    @State private var welcomeWeek: EasierWeek?
    @State private var askedWelcome = false
    /// The AI features are off: the offer says what needs them and asks after the purchase.
    @State private var proNeedsAI = false

    var body: some View {
        NavigationStack(path: model.path(.today)) {
            screen
                .navBarVisibility(.hidden)
                .appRoutes()
                .tabRoot(.today)
        }
        .cardZoom(.today)
        .journalMorningPrompt()
    }

    private var screen: some View {
        ZStack {
            ScreenBackground(glow: Palette.Glow.today)
            if let today = model.today {
                PageScroll {
                    TodayContent(today: today, openSettings: openSettings, openCoach: openCoach, openCoachWeek: openCoachWeek, openCoachChat: openCoachChat, openShare: { sharing = true })
                        .padding(.bottom, PageGrid.tabBottom)
                }
                .refreshable {
                    // Pulled down: the coach's cards ask again even when Today is the same.
                    model.coachAskedAt = .distantPast
                    await model.refresh(announce: true)
                }
                .tabTopBar {
                    DayBar(date: model.headerDay(today.date))
                    Spacer(minLength: 0)
                    HeaderCapsule(share: { sharing = true }, coach: openCoach, settings: openSettings)
                }
            } else {
                TabWaiting(message: model.errorMessage, week: true, coach: openCoach, settings: openSettings) { await model.refresh() }
            }
        }
        .task {
            await model.refreshIfStale(.today)
            await DeviceLocation.refreshIfFollowing(model)
        }
        .sheet(isPresented: $sharing) {
            if let today = model.today { ShareSheet(source: .today(today)) }
        }
        // Decision B (part O): once, when Today is ready after the setup's animation.
        .task(id: model.today != nil && !model.needsSetup) { await offerPro() }
        // Welcome back after a training gap: the gap question, once per gap (src/coach-gap-checkin.js).
        .task(id: model.today != nil && !model.needsSetup) { await askWelcomeBack() }
        .sheet(item: $welcome) { q in WelcomeBackSheet(question: q, week: welcomeWeek) }
        .fullScreenCover(isPresented: $proOffer) {
            PaywallView(close: { proOffer = false },
                        allowAI: proNeedsAI ? { [model] in try await model.api.allowAI(); model.setAIOff(false) } : nil, setupEnd: true)
        }
    }

    /// Asked once per app run, never in the demo or before the setup.
    private func askWelcomeBack() async {
        guard !askedWelcome, model.today != nil, !model.needsSetup, !model.demo, !model.offline else { return }
        askedWelcome = true
        guard let reply = try? await model.api.welcomeBack(), let question = reply.0 else { return }
        let week = reply.1
        welcomeWeek = week
        welcome = question
    }

    /// The answer came under the animation, so the offer follows Today in
    /// under a second. No answer (a weak signal): it waits for the next Today.
    private func offerPro() async {
        guard SetupProOffer.pending, model.today != nil, !model.needsSetup else { return }
        var answer = SetupProOffer.answer
        if answer == nil { answer = await SetupProOffer.ask(model) }
        guard let known = answer else { return }
        guard let needsAI = known else {
            SetupProOffer.pending = false
            return
        }
        // Today is seen first, then the offer slides up; not when Today was left meanwhile.
        try? await Task.sleep(for: .milliseconds(700))
        guard !Task.isCancelled, model.tab == .today else { return }
        SetupProOffer.markShown()
        proNeedsAI = needsAI
        proOffer = true
    }
}

/// The Today screen without the scroll view, so tests can render it whole.
struct TodayContent: View {
    @Environment(AppModel.self) private var model
    let today: TodaySnapshot
    var openSettings: () -> Void = {}
    var openCoach: () -> Void = {}
    /// The coach on the week's summary and proposal.
    var openCoachWeek: () -> Void = {}
    var openCoachChat: (Int) -> Void = { _ in }
    var openShare: () -> Void = {}
    /// The account's first letter on the settings button (GET /app/api/me).

    /// "Upravit přehled": the cards below wiggle and can be moved, removed and added.
    @State private var editing = false
    /// The month calendar (MonthCalendarSheet), from a tap on the month.
    @State private var showMonth = false
    /// Nastavení → Kouč na obrazovkách: the coach's card on Dnes.
    @AppStorage(CoachTextPlaces.shownKey("today")) private var coachShown = true
    /// "Dokonči nastavení" is still open (FinishSetupCard): it takes the morning question's place.
    @AppStorage(FinishSetup.sinceKey) private var finishingSetup: Double = 0
    /// Where "Dokonči nastavení" sits, fixed once shown: a number arriving later
    /// does not move the card (and close its sheet) while it is in use.
    @State private var setupCardPlace: Bool?
    private var setupCardAfterCoach: Bool { setupCardPlace ?? (today.readiness.score != nil) }
    @AppStorage(FinishSetup.goalKey) private var setupGoalSet = false
    @AppStorage(FirstDays.sinceKey) private var setupSince: Double = 0
    @AppStorage(FirstDays.firstScoreKey) private var firstScoreDay = ""
    /// Sunday 19:00 to Monday 12:00: the week's numbers for the coach card (SundayWeek).
    @State private var sundayWeek: WeekSummary?
    @AppStorage(SundayWeek.openedKey) private var weekOpened = ""
    /// The coach's own proposal for next week (Pro): it keeps the card until it is saved, also once opened.
    @State private var proposal: WeekProposal?
    @AppStorage(WeekProposalState.key) private var proposalRevision = 0
    private var proposedWeek: WeekDraft? { proposal?.week.flatMap { $0.status == "draft" ? $0 : nil } }
    private var weekShown: (WeekSummary, String)? {
        guard selectedDate == nil, page == nil, !model.demo, let week = sundayWeek, week.start == SundayWeek.start(),
              weekOpened != week.start || proposedWeek != nil, 
              // On Monday the proposal is "this week", so the week that ended is the last one.
              let text = SundayWeek.text(week, last: proposedWeek.map { $0.weekStart <= today.date } ?? false) else { return nil }
        return (week, text)
    }

    /// Part O (zadani/O.md 2 and 4): the coach's fixed first words for a new
    /// athlete, today only: without a number yet while the goal is not set,
    /// and on the day the first number comes. Otherwise nil (the usual text).
    private var firstWords: (String, String)? {
        guard selectedDate == nil, !model.demo, setupSince > 0,
              Date().timeIntervalSince1970 - setupSince < Double(FirstDays.days) * 86_400 else { return nil }
        if today.readiness.score == nil, !model.noWearable, FinishSetup.showing(finishingSetup), !setupGoalSet {
            return (L10n.tr("Na začátek číslo nepotřebuješ."), L10n.tr("Nastav si cíl a kouč ti naplánuje první týden."))
        }
        if today.readiness.score != nil, firstScoreDay == today.date,
           today.date != AppModel.localDate(Date(timeIntervalSince1970: setupSince)) {
            return (L10n.tr("Tvoje první Připravenost je tady."),
                    L10n.tr("Porovnává minulou noc s tvým obvyklým a během prvního měsíce se zpřesní."))
        }
        return nil
    }
    /// A neighbouring day drawn beside this one during a swipe (DayPager.swift).
    @Environment(\.dayPage) private var page
    private var selectedDate: String? { page.map(\.selectedDate) ?? model.selectedDate }

    /// iPhone Duo open: the day's cards on the left, the widgets on the right (WideLayout).
    @Environment(\.wideLayout) private var wide

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // The month and the week stay put while the day below is swiped
            // (Petr, 2026-11-11, as Bevel); a day drawn beside has none.
            if page == nil && !editing {
                VStack(alignment: .leading, spacing: 0) { header }
                    .padding(.horizontal, PageGrid.margin)
                    .padding(.top, 16)
            }
            day
                .padding(.horizontal, PageGrid.margin)
                .padding(.top, editing ? 16 : 0)
                .daySwipe(date: today.date, enabled: !editing) { page in page.today.map { AnyView(TodayContent(today: $0)) } }
        }
        .sheet(isPresented: $showMonth) { MonthCalendarSheet(date: today.date) }
        .task(id: page == nil && !model.demo ? SundayWeek.start() : nil) {
            guard page == nil, !model.demo, let start = SundayWeek.start() else { return }
            sundayWeek = try? await model.api.weekSummary(start: start)
        }
        // Again when the chat was opened (the proposal has its chat then) or changed it.
        .task(id: page == nil && !model.demo ? SundayWeek.start().map { "\($0) \(weekOpened) \(proposalRevision)" } : nil) {
            guard page == nil, !model.demo, SundayWeek.start() != nil else { proposal = nil; return }
            let api = model.api
            for wait in [0, 5, 20] {
                if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
                if Task.isCancelled { return }
                // Its own task: opening the chat meanwhile must not cut the server off while it plans the week.
                let asked = Task { try await api.weekProposal() }
                if let next = try? await asked.value {
                    if !Task.isCancelled { proposal = next }
                    return
                }
            }
        }
    }

    /// The day under the week: what a swipe moves.
    @ViewBuilder private var day: some View {
        VStack(alignment: .leading, spacing: 0) {
            if wide && !editing {
                // Petr, 2026-11-03: the three numbers and the coach's advice on the right,
                // seen without scrolling; the readiness, food and the day on the left.
                HStack(alignment: .top, spacing: WideLayout.gap) {
                    VStack(alignment: .leading, spacing: 0) {
                        readiness
                        // One column of widgets: the left half is the column.
                        board.environment(\.wideLayout, false).padding(.top, 28)
                    }
                    .frame(maxWidth: .infinity, alignment: .topLeading)
                    VStack(alignment: .leading, spacing: 0) { dayNumbers }
                        .padding(.top, 24)
                        .frame(maxWidth: .infinity, alignment: .topLeading)
                }
            } else {
                if !editing {
                    readiness
                    dayNumbers
                }
                board.padding(.top, editing ? 0 : 28)
            }
        }
    }

    private var board: some View {
        WidgetBoard(panel: .today,
                    data: WidgetData(panel: .today, today: today, health: page.map(\.health) ?? model.health, training: model.training, food: page.map(\.food) ?? model.food, patterns: model.patterns),
                    editing: $editing,
                    editTitle: "Upravit přehled")
    }

    /// The month, the week and the data's state, across the whole width.
    @ViewBuilder private var header: some View {
        // B3 (Petr, 2026-10-15): the month as the title and the week below it.
        TabHeader(date: model.headerDay(today.date), share: openShare, month: { showMonth = true }, coach: openCoach, settings: openSettings)
        WeekStrip(date: model.headerDay(today.date)).padding(.top, 14)

        if selectedDate == nil && !model.demo {
            DataAgePill()
            ConnectionProblemCard()
        }
    }

    /// By the date, not the steps' hour: after midnight a day kept from the
    /// evening is yesterday (audit T8). The demo's sample day has a fixed date.
    private var isToday: Bool {
        model.demo ? today.steps.hour != nil : today.date == AppModel.localDate(Date())
    }

    /// Readiness and, in the first two weeks, what fills Today.
    @ViewBuilder private var readiness: some View {
        // The greeting over the landscape with the weather and the athlete's
        // status (1.2 concept), for today only; another day starts with its numbers.
        if selectedDate == nil {
            TodayGreeting(weather: today.weather, wide: wide)
                .padding(.top, 8)
        }
        ReadinessHero(readiness: today.readiness, date: today.date, nightMissing: today.sleep == nil, isToday: isToday, noWearable: model.noWearable, learningInCard: journey,
                      recovery: selectedDate == nil ? today.recoveryTime : nil, sample: model.demo)
            // Over the landscape's faded foot.
            .padding(.top, selectedDate == nil ? -10 : 16)

        // Readiness still learning: the First days card counts the nights in the headline's place (A1 part b).
        if journey {
            FirstDaysCard(today: today, openCoach: openCoach).padding(.top, 12)
        }

        // No watch or ring: one way to add one (D-DNES-1, "Connect a device").
        if selectedDate == nil && model.noWearable && today.readiness.score == nil && !model.demo {
            Button {
                model.settingsOpenSources = true
                openSettings()
            } label: {
                Text("Připojit zařízení").font(Typo.bodyStrong).foregroundStyle(Palette.onButton)
                    .padding(.horizontal, 18).frame(minHeight: 44)
                    .background(Palette.button, in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .padding(.top, 14)
            .accessibilityHint(Text(verbatim: L10n.tr("Otevře Zdroje dat, kde připojíš hodinky nebo prsten")))
        }

        // Right after the setup, what it left for Today (concept v38): the
        // goal, the training days, where one lifts and the notifications.
        // With a number already (the watch's history), the coach comes first.
        if selectedDate == nil && !model.demo && FinishSetup.showing(finishingSetup) && !setupCardAfterCoach {
            FinishSetupCard(today: today).padding(.top, 20)
                .onAppear { setupCardPlace = setupCardPlace ?? false }
        }

        // The morning question, for now right under the readiness (concept
        // point 3). Its answer never changes the number.
        if selectedDate == nil && !model.demo && !FinishSetup.showing(finishingSetup) {
            TodayMorningQuestion(date: today.date, feeling: today.checkin)
                // A new day is a new question, also past midnight in a running app.
                .id(today.date)
        }

        // The first two weeks after the setup: what fills Today (FirstDaysCard).
        if selectedDate == nil && !model.demo && !journey {
            FirstDaysCard(today: today, openCoach: openCoach).padding(.top, 20)
        }
    }

    /// Today with readiness still learning: the First days card replaces the headline.
    private var journey: Bool { selectedDate == nil && !model.demo && FirstDaysCard.journey(today, noWearable: model.noWearable) }

    /// The key numbers, then the coach with today's workout (the activity of
    /// the day) and the weather, then what the coach asks. In a wide window they
    /// head the right column, the numbers and the workout's Start seen without
    /// scrolling (Petr, 2026-11-03).
    @ViewBuilder private var dayNumbers: some View {
        TodayDials(today: today)
            .padding(.top, wide ? 0 : 16)

        if selectedDate == nil && !model.demo {
            // Today's pill not logged an hour after the usual time.
            MissedPillCard(pill: today.cycle?.pill, date: today.date)
        }

        if selectedDate == nil {
            // The coach right under the numbers (Today audit 10): the sentence
            // and its one action, today's workout with Start (or the activity of
            // the day), the plan's line and Regenerace
            // (TodayTraining.swift). With the coach off on Dnes the action stands alone.
            if coachShown, let words = firstWords {
                CoachTextCard(screen: "today", fallbackText: words.0, fallbackAdvice: words.1, live: false,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) { TodayCoachAction(today: today); coachThings(plain: true) }), why: TodayWhy(today))
                    .padding(.top, 12)
            } else if coachShown, !model.demo, let tired = today.tiredCheck {
                // "Tired" this morning: the coach asks again before the session (Ranní otázka concept).
                CoachTextCard(screen: "today", fallbackText: tired.text, fallbackAdvice: tired.advice,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) {
                                  TiredCheckBlock(check: tired)
                                  if !TodayCoachAction.planned(today).isEmpty {
                                      Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 14)
                                      TodayCoachAction(today: today)
                                  }
                                  coachThings(plain: true)
                              }), pinned: (tired.text, tired.advice ?? ""), why: TodayWhy(today))
                    .padding(.top, 12)
            } else if coachShown, !model.demo, let back = today.illnessReturn {
                // Back from Sick: "Easing back in" and how today's session felt (Kouč concept 4).
                CoachTextCard(screen: "today", fallbackText: L10n.tr("Postupný návrat"), fallbackAdvice: back.text,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) {
                                  IllnessReturnBlock(card: back)
                                  if !TodayCoachAction.planned(today).isEmpty {
                                      Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 14)
                                      TodayCoachAction(today: today)
                                  }
                                  coachThings(plain: true)
                              }), pinned: (L10n.tr("Postupný návrat"), back.text), why: TodayWhy(today))
                    .padding(.top, 12)
            } else if coachShown, let shown = weekShown {
                // Sunday evening to Monday noon: how the week went, Open leads to the chat's summary.
                let (week, text) = shown
                let advice = proposedWeek.map { $0.weekStart <= today.date ? L10n.tr("Tady je plán na tento týden.") : L10n.tr("Tady je plán na příští týden.") }
                    ?? L10n.tr("Otevři svůj týden a vyber si jeden cíl.")
                CoachTextCard(screen: "today", fallbackText: text, fallbackAdvice: advice,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) {
                                  if let proposedWeek {
                                      ProposedWeekRow(week: proposedWeek) {
                                          if let chat = proposal?.chatId { openCoachChat(chat) } else { openCoachWeek() }
                                      }
                                  } else {
                                      SundayWeekRow(summary: week, open: openCoachWeek)
                                  }
                                  if !TodayCoachAction.planned(today).isEmpty {
                                      Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 14)
                                      TodayCoachAction(today: today)
                                  }
                                  coachThings(plain: true)
                              }), pinned: (text, advice), why: TodayWhy(today), whyLast: proposedWeek != nil)
                    .padding(.top, 12)
            } else if coachShown, let missed = today.missedWorkout {
                // A key workout missed this week: the card proposes its day (Petr 2026-11-21).
                CoachTextCard(screen: "today", fallbackText: TodayCoachWords.split(today.summary).text, fallbackAdvice: TodayCoachWords.split(today.summary).advice,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) {
                                  MissedWorkoutBlock(missed: missed)
                                  // Today's own workouts keep their Start under it.
                                  if !TodayCoachAction.planned(today).isEmpty {
                                      Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 14)
                                      TodayCoachAction(today: today)
                                  }
                                  coachThings(plain: true)
                              }), pinned: (missed.text, missed.advice), why: TodayWhy(today))
                    .padding(.top, 12)
            } else if coachShown, !model.demo, let played = today.played {
                // Yesterday's practice or match nothing recorded (other sports): its
                // own block in the one coach card, as a missed workout's.
                CoachTextCard(screen: "today", fallbackText: TodayCoachWords.split(today.summary).text, fallbackAdvice: TodayCoachWords.split(today.summary).advice,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) {
                                  PlayedCard(played: played, plain: true).id(played.date + played.type)
                                  if !TodayCoachAction.planned(today).isEmpty {
                                      Rectangle().fill(Palette.hairline).frame(height: 1).padding(.vertical, 14)
                                      TodayCoachAction(today: today)
                                  }
                                  coachThings(plain: true)
                              }), why: TodayWhy(today))
                    .padding(.top, 12)
            } else if coachShown {
                CoachTextCard(screen: "today", fallbackText: TodayCoachWords.split(today.summary).text, fallbackAdvice: TodayCoachWords.split(today.summary).advice,
                              tip: AnyView(VStack(alignment: .leading, spacing: 0) { TodayCoachAction(today: today); coachThings(plain: true) }), why: TodayWhy(today))
                    .padding(.top, 12)
            } else {
                TodayCoachAction(today: today)
                    .padding(18)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .cardSurface(cornerRadius: 22)
                    .padding(.top, 12)
            }

            // The coach's part failed: why and Try again, not an empty card (audit T7).
            if coachShown, today.unavailable?.contains("coach") == true {
                PartUnavailableNote(text: "Kouče se teď nepodařilo načíst")
            }

            // "Did you play?": yesterday's practice or match nothing recorded (other sports).
            // Its own card when the coach card holds something else or is off.
            if !model.demo, let played = today.played, !coachShown || firstWords != nil || today.tiredCheck != nil || today.illnessReturn != nil || today.missedWorkout != nil {
                PlayedCard(played: played).id(played.date + played.type).padding(.top, 12)
            }

            // Aurin Pro under the coach, so a late answer never pushes the
            // readiness down (UX review 2026-12-10, point 11).
            if !model.demo { ProBanner() }

            // Day 1 with a number (screen 02-todayh): what the setup left, after the coach.
            if !model.demo && FinishSetup.showing(finishingSetup) && setupCardAfterCoach {
                FinishSetupCard(today: today).padding(.top, 12)
                    .onAppear { setupCardPlace = setupCardPlace ?? true }
            }

            if today.trainingPlan?.paused == true {
                PlanPausedCard().padding(.top, 10)
            }
            // What the coach asks today (check-in, review after a workout, week
            // check, threshold, the plan's proposal) sits in the Coach card above
            // (Petr 2026-11-24: one coach card). With the coach off on Dnes it is
            // a card of its own, so its buttons stay. It keeps its gap only while
            // it shows (an empty one left a hole).
            if !coachShown {
                coachThings(plain: false)
            }
        }
    }
}

extension TodayContent {
    /// What the coach asks today: plain inside the Coach card, or its own card.
    func coachThings(plain: Bool) -> some View {
        CoachThingsCard(proposal: today.trainingPlan?.paused == true ? nil : today.trainingPlan?.proposal,
                        openCoach: openCoach, top: plain ? 0 : 12, plain: plain)
    }
}

/// When the day changes, the new one slides in from its side (a later day
/// from the right) and fades in.
private struct DaySlide: ViewModifier {
    let date: String
    @State private var shift: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .offset(x: shift)
            .opacity(1 - Double(min(abs(shift) / 40, 1)) * 0.85)
            .onChange(of: date) { old, new in
                shift = new > old ? 40 : -40
                // After this frame, so the move starts from the side.
                Task { @MainActor in withMotion(.snappy(duration: 0.3)) { shift = 0 } }
            }
    }
}

extension View {
    func daySlide(date: String) -> some View {
        modifier(DaySlide(date: date))
    }
}

/// "Apple Health, data ze včera 21:10, obnovit" under the day when Apple
/// Health last reached the server more than 3 hours ago (its source named,
/// Today audit 20), and the same for Google Health, Intervals.icu, Ultrahuman
/// or WHOOP not reached for over 12 hours, when Settings → Zdroje dat turns
/// their dot orange (wave 4, 28.3); nothing while all is fresh. A tap syncs
/// and reloads Today.
struct DataAgePill: View {
    @Environment(AppModel.self) private var model
    private var health: AppleHealth { AppleHealth.shared }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 300)) { context in
            let shown = lines(now: context.date)
            if !shown.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(shown, id: \.self) { pill($0) }
                }
                // Under the day's name, past its back arrow.
                .padding(.leading, 34)
                .padding(.top, 2)
            }
        }
    }

    private func lines(now: Date) -> [String] {
        var out: [String] = []
        if health.enabled, let last = health.lastSync, let text = Self.text(last: last, now: now) { out.append("Apple Health, " + text) }
        return out + Self.stale(model.today?.dataSources ?? [], now: now)
    }

    private func pill(_ line: String) -> some View {
        Button { Task { await model.refresh() } } label: {
            HStack(spacing: 6) {
                Image(systemName: "clock").scaledFont(11, weight: .semibold)
                Text(verbatim: line)
                Text("obnovit").fontWeight(.bold).padding(.leading, 4)
            }
            .font(.footnote.weight(.medium))
            .foregroundStyle(Palette.amber)
            .padding(.horizontal, 10)
            .frame(height: 26)
            .background(Palette.amberSoft, in: Capsule())
            // 44 pt to tap, grown only downwards: the week strip's days
            // sit right above it.
            .padding(.bottom, 18).contentShape(Rectangle()).padding(.bottom, -18)
        }
        .buttonStyle(.plain)
        .disabled(model.loading || health.syncing)
    }

    /// "Google Health, data ze včera 21:10" for each server source not reached
    /// for over 12 hours (IntegrationCard.stale, as in Settings).
    static func stale(_ sources: [DataSource], now: Date) -> [String] {
        sources.compactMap { source in
            guard let last = source.lastSuccessAt.flatMap(SourceActions.date), IntegrationCard.stale(last, now: now) else { return nil }
            return (source.name ?? source.provider) + ", " + age(last: last, now: now)
        }
    }

    /// "data z 6:42", "data ze včera 21:10" or "data z 9. 10. 21:10" once the
    /// last sync is over 3 hours old; nil before.
    static func text(last: Date, now: Date, calendar: Calendar = .current) -> String? {
        guard now.timeIntervalSince(last) > 3 * 3600 else { return nil }
        return age(last: last, now: now, calendar: calendar)
    }

    /// "data z 6:42", "data ze včera 21:10" or "data z 9. 10. 21:10", also for
    /// each source in Settings → Data sources.
    static func age(last: Date, now: Date, calendar: Calendar = .current) -> String {
        let time = ClockText.format(last)
        if calendar.isDate(last, inSameDayAs: now) { return L10n.f("data z %@", time) }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(last, inSameDayAs: yesterday) {
            return L10n.f("data ze včera %@", time)
        }
        let day = DateFormatters.make(L10n.isEnglish ? "MMM d" : "d. M.", locale: Fmt.locale, timeZone: calendar.timeZone, template: L10n.isEnglish)
        return L10n.f("data z %@ %@", day.string(from: last), time)
    }
}

/// The days on Dnes, Zdraví and Jídlo: the calendar week, Monday to Sunday,
/// as in the concepts (rule T1, device comparison of build 602 point 7), one
/// week a swipe from four months back to this week (on Jídlo two weeks
/// ahead). A swipe of the day below moves the shown day by one day. A dot in
/// the readiness colour under each day (/app/api/days, the shown week from
/// Today first), today's letter bold, the shown day in the grey pill. A tap
/// opens that day; later days are faint and do nothing.
struct WeekStrip: View {
    @Environment(AppModel.self) private var model
    /// The day on screen (the demo's sample day).
    let date: String
    /// Food: the days of the next two weeks can be picked too.
    var ahead = false
    /// The Monday of the week in sight, as it scrolls.
    @State private var centered: String?
    /// The strip grows with the letter and the date (WeekDayCell, the same on Trénink).
    @ScaledMetric(relativeTo: .caption) private var height: CGFloat = WeekDayCell<EmptyView>.height
    /// Food: what was eaten of each day's target, for the rings (the last 30 days).
    @State private var foodDays: [String: FoodHistory.Day] = [:]

    private var today: String { AppModel.localDate(Date()) }
    private var lastDay: String { ahead ? (AppModel.shift(today, by: AppModel.foodDaysAhead) ?? today) : today }
    /// The day picked, at once: the strip moves while the day below still loads.
    private var shown: String { model.demo ? date : (model.selectedDate ?? today) }
    /// Four months back, further when an older day is on screen.
    /// (ISODay.range stops at 400 days, so never more than that.)
    /// Whole weeks, Monday to Sunday, so that a swipe turns one week.
    private var days: [String] {
        let first = max(min(ISODay.shift(today, -120), ISODay.shift(shown, -14)), ISODay.shift(lastDay, -386))
        return ISODay.range(Self.monday(first), ISODay.shift(Self.monday(lastDay), 6))
    }

    static func monday(_ day: String) -> String { ISODay.shift(day, -ISODay.weekdayIndex(day)) }

    var body: some View {
        Group {
            if model.demo {
                // The sample day's week as one row: the screenshots cannot draw a scroll view.
                HStack(spacing: 0) {
                    ForEach(ISODay.range(ISODay.shift(date, -ISODay.weekdayIndex(date)), ISODay.shift(date, 6 - ISODay.weekdayIndex(date))), id: \.self) { day in
                        Button {} label: { cell(day) }.buttonStyle(.plain).disabled(true).frame(maxWidth: .infinity)
                    }
                }
            } else {
                strip
            }
        }
        // No bleed past the page margin: the strip lines up with the cards (617 #13).
        // Food's rings: the last 30 days, again after a meal is logged today.
        .task(id: ahead ? model.food?.kcal : nil) {
            guard ahead else { return }
            await loadFood()
        }
    }

    // Moved only through its scrollPosition, never a ScrollViewProxy (see
    // TrainingCalendarCard.strip: the iPhone Duo).
    private var strip: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                ForEach(days, id: \.self) { day in
                    Button { Task { await pick(day) } } label: { cell(day) }
                        .buttonStyle(.plain)
                        .disabled(day > lastDay || model.dayLocked)
                        .containerRelativeFrame(.horizontal, count: 7, spacing: 0)
                        .id(day)
                }
            }
            .scrollTargetLayout()
        }
        .scrollIndicators(.hidden)
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $centered, anchor: .leading)
        .frame(height: height)
        .onAppear { centered = Self.monday(shown) }
        .onChange(of: shown) { _, day in
            let week = Self.monday(day)
            if week != centered { withMotion(.easeOut(duration: 0.25)) { centered = week } }
        }
        // The readiness dots of the months in sight, once each (a month a call).
        .task(id: months) {
            // Food has rings instead (FoodDayRing, as its month sheet).
            guard !ahead else { return }
            let oldest = ISODay.shift(today, -90)
            for month in months { await model.loadDays(from: max(month, oldest), to: ISODay.monthEnd(month)) }
        }
    }

    /// The months of the seven days in sight that the server still has (90 days back).
    private var months: [String] {
        let middle = ISODay.shift(centered ?? Self.monday(shown), 3)
        let oldest = ISODay.monthStart(ISODay.shift(today, -90))
        let list = [ISODay.shift(middle, -3), ISODay.shift(middle, 3)].map(ISODay.monthStart).filter { $0 >= oldest && $0 <= today }
        return Array(Set(list)).sorted()
    }

    /// A day after today only on Food, as many days on as the arrows would go.
    private func pick(_ day: String) async {
        let from = model.selectedDate ?? today
        if day > today, day > from {
            await model.showDay(offset: ISODay.range(from, day).count - 1, ahead: true)
        } else if day > today {
            await model.showDay(offset: -(ISODay.range(day, from).count - 1), ahead: true)
        } else {
            await model.showDate(day)
        }
    }

    /// The day's readiness ring: the days loaded (score and zone), today's
    /// own score before they arrive; the sample week has only zones, so its
    /// rings are drawn from them.
    private func readiness(_ day: String) -> DayMark {
        if let values = model.dayValues[day], values.readiness != nil { return DayMark(metric: .readiness, values: values) }
        var score: Int?
        var zone = model.today?.week?.first(where: { $0.date == day })?.zone
        if let today = model.today, today.date == day, let own = today.readiness.score { score = own; zone = today.readiness.zone }
        if score == nil, model.demo, let zone { score = zone == "green" ? 78 : 62 }
        guard let score else { return DayMark(metric: .readiness, values: nil) }
        return DayMark(metric: .readiness, values: DayValues(date: day, readiness: .init(score: score, zone: zone), sleep: nil, strain: nil, hrv: nil))
    }

    /// The day in the shared cell (WeekDayCell): on Dnes the readiness ring of
    /// the month calendar, on Jídlo the ring of the day's
    /// calories as its month sheet (Petr 2026-11-22, variant B).
    private func cell(_ day: String) -> some View {
        let selected = day == shown, future = day > lastDay
        return WeekDayCell(day: day, today: today, selected: selected, faint: future, solid: ahead) {
            if ahead {
                // Every day up to today has its ring (Petr, 611 test: Sunday had none).
                // Today before a meal is the empty track, not "nothing logged".
                // Days ahead get the empty track too (Petr, 611: a ring on every day).
                if day >= today, foodDays[day]?.logged != true {
                    Circle().stroke(Palette.track, lineWidth: 3.5).frame(width: 22, height: 22)
                } else if !foodDays.isEmpty, day >= foodFirst, day < today || foodDays[day]?.logged == true {
                    FoodDayRing(day: foodDays[day], value: .calories, size: 22)
                }
            } else {
                // The month calendar's readiness ring (Petr, 611 test: rings as on Jídlo);
                // a day without a score is dashed, as in the month.
                DayRing(mark: readiness(day)).frame(width: 26, height: 26)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ahead ? Self.spokenFood(day, foodDays[day]) : Fmt.dayMonth(day) + ", " + readiness(day).spoken)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    /// The first day the rings cover (the history's 30 days).
    private var foodFirst: String { ISODay.shift(today, -29) }

    private func loadFood() async {
        let history = model.demo
            ? FoodHistory.demo(today: today, target: model.food?.target ?? 2650)
            : try? await model.api.foodHistory(days: 30)
        guard let history else { return }
        foodDays = Dictionary(history.list.map { ($0.date, $0) }, uniquingKeysWith: { a, _ in a })
    }

    /// "Wednesday 11, 1 850 of 2 400 kcal" or "…, nothing logged": the ring said aloud.
    static func spokenFood(_ day: String, _ food: FoodHistory.Day?) -> String {
        guard let food else { return Fmt.dayMonth(day) }
        guard food.logged, let kcal = food.kcal else { return Fmt.dayMonth(day) + ", " + L10n.tr("jídlo nezapsáno") }
        if let target = food.target, target > 0 {
            return Fmt.dayMonth(day) + ", " + L10n.f("Snězeno %@ z %@ kcal", Fmt.int(kcal), Fmt.int(target))
        }
        return Fmt.dayMonth(day) + ", " + Fmt.int(kcal) + " kcal"
    }
}

/// One day of every week strip, on Dnes, Trénink and Jídlo (Petr 2026-11-22,
/// variant B): the weekday, the date in SF and one 30 pt place for the
/// section's mark, so the strip is as tall on every tab and never jumps
/// when the tab changes. The day picked sits in the grey pill; today's
/// letter is bold; days that cannot be picked are faint.
struct WeekDayCell<Mark: View>: View {
    /// The strip's height at the default text size.
    static var height: CGFloat { 97 }

    let day: String
    let today: String
    let selected: Bool
    var faint = false
    /// The day picked on a solid ink pill (Training and Food, 1.2 concept);
    /// Today keeps the soft one, so its rings stay readable.
    var solid = false
    @ViewBuilder var mark: Mark

    var body: some View {
        let isToday = day == today
        VStack(spacing: 5) {
            Text(verbatim: Fmt.weekdayShort(day)).font(Typo.tiny.weight(isToday ? .bold : selected ? .semibold : .medium))
                .foregroundStyle(selected && solid ? Palette.onButton : selected || isToday ? Palette.ink : Palette.muted)
            Text(verbatim: Fmt.dayNumber(day))
                .scaledFont(15, weight: .semibold, cap: .denseCap)
                .foregroundStyle(selected && solid ? Palette.onButton : faint ? Palette.faint : Palette.ink)
                .frame(width: 34, height: 30)
            // The place stays when a day has no mark, so every cell is as tall.
            // On the ink pill the mark keeps the paper under it.
            Color.clear.frame(width: 44, height: 30)
                .background { if selected && solid { Circle().fill(Palette.background) } }
                .overlay { mark }
        }
        .padding(.vertical, 6)
        .frame(width: 46)
        .background {
            if selected { RoundedRectangle(cornerRadius: solid ? 22 : 14, style: .continuous).fill(solid ? Palette.button : Palette.track) }
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }
}

/// The top of the four tabs (Petr, 2026-10-25): the month as the title and one
/// glass capsule on the right (HeaderCapsule), the same on Dnes, Trénink, Jídlo
/// and Zdraví. "Dnes" next to it leads back from another day, on every tab. The
/// capsule sits on the middle of the month's letters, not of its line.
struct TabHeader<Extra: View>: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dayPage) private var page
    let date: String
    /// Trénink keeps its own day in the calendar: it passes showToday instead.
    var followsDay = true
    /// Trénink on another day than today: back to today in its calendar.
    var showToday: (() -> Void)? = nil
    /// Sdílet, only on Dnes.
    var share: (() -> Void)? = nil
    /// The month calendar, only on Dnes: the month becomes a button with ⌄.
    var month: (() -> Void)? = nil
    var coach: () -> Void
    var settings: () -> Void
    @ViewBuilder var extra: Extra
    /// Newsreader's capital height at 30 points.
    @ScaledMetric(relativeTo: .title) private var capHeight: CGFloat = 20.4

    var body: some View {
        // "Dnes" and the capsule are 8 pt apart: they never melt into one.
        ChromeGlassGroup(spacing: 4) {
            HStack(spacing: 8) {
                // The month keeps its full width and size on every day: "Dnes"
                // gives way instead, down to its arrow (Petr, 2026-11-12: "Novem…").
                title
                    .alignmentGuide(VerticalAlignment.center) { $0[.firstTextBaseline] - capHeight / 2 }
                    .layoutPriority(1)
                Spacer(minLength: 4)
                if let back = backToToday {
                    Button(action: back) {
                        ViewThatFits(in: .horizontal) {
                            Label("Dnes", systemImage: "arrow.uturn.backward")
                                .lineLimit(1).fixedSize()
                            Image(systemName: "arrow.uturn.backward")
                        }
                        .font(.footnote.weight(.semibold)).foregroundStyle(Palette.ink)
                        .padding(.horizontal, 12).frame(height: 36)
                        .contentShape(Capsule())
                        .tapTarget(width: 44, height: 36)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Dnes")
                    .chromeGlass(in: Capsule())
                    .chromeShadow(0.08, radius: 6, y: 2)
                    .disabled(model.demo || (followsDay && model.dayLocked))
                }
                HeaderCapsule(share: share, coach: coach, settings: settings) { extra }
            }
        }
    }

    @ViewBuilder private var title: some View {
        // "Thu, Oct 8" (1.2 concept): the short month, so it never cuts beside the capsule.
        let text = Text(verbatim: Fmt.weekdayDayMonthShort(date))
            .font(Typo.heading(28, relativeTo: .title))
            .foregroundStyle(Palette.ink)
            .lineLimit(1).minimumScaleFactor(0.7)
        let withChevron = HStack(alignment: .firstTextBaseline, spacing: 6) {
            text
            Image(systemName: "chevron.down")
                .scaledFont(13, weight: .semibold, cap: .denseCap)
                .foregroundStyle(Palette.muted)
        }
        if let month, !model.demo {
            Button(action: month) {
                withChevron
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Fmt.capitalized(Fmt.weekdayDayMonth(date)) + " " + Fmt.yearWeekSpoken(date))
            .accessibilityHint(L10n.tr("Otevře kalendář měsíce"))
            .accessibilityAddTraits(.isHeader)
        } else if month != nil {
            // The sample day has no month to show: the same look, nothing to tap
            // (a disabled button would grey the month out).
            withChevron
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Fmt.capitalized(Fmt.weekdayDayMonth(date)) + " " + Fmt.yearWeekSpoken(date))
                .accessibilityAddTraits(.isHeader)
        } else {
            text
                .accessibilityLabel(Fmt.capitalized(Fmt.weekdayDayMonth(date)) + " " + Fmt.yearWeekSpoken(date))
                .accessibilityAddTraits(.isHeader)
        }
    }

    private var backToToday: (() -> Void)? {
        if !followsDay { return showToday }
        guard (page.map(\.selectedDate) ?? model.selectedDate) != nil else { return nil }
        return { Task { await model.showToday() } }
    }
}

extension TabHeader where Extra == EmptyView {
    init(date: String, followsDay: Bool = true, showToday: (() -> Void)? = nil, share: (() -> Void)? = nil,
         month: (() -> Void)? = nil, coach: @escaping () -> Void, settings: @escaping () -> Void) {
        self.init(date: date, followsDay: followsDay, showToday: showToday, share: share, month: month, coach: coach, settings: settings) { EmptyView() }
    }
}

/// The tab header's glass capsule: Kouč (Two lights, CoachEntryButton), the
/// tab's own button (Sdílet only on Dnes, the barcode on Jídlo) and the account. The pinned bar shows the same
/// capsule once the header has scrolled away (Petr, 2026-10-25). The same
/// visible gap between every icon, the account and the left edge (Petr,
/// 2026-10-26): each icon is as wide as its symbol plus padding. SF Symbols keep
/// about 2.5 pt of their own space at each side, so the padding next to the
/// account and the left edge is larger (measured on the CI screenshots).
struct HeaderCapsule<Extra: View>: View {
    var share: (() -> Void)? = nil
    var coach: () -> Void
    var settings: () -> Void
    @ViewBuilder var extra: Extra

    var body: some View {
        // The coach first, then the tab's own button, the account last
        // (Petr's "B", 2026-11-16: the same order in every capsule).
        HStack(spacing: 0) {
            CoachEntryButton(size: 42, action: coach)
                .padding(.trailing, -4)
            extra
            if let share { HeaderIcon(systemImage: "square.and.arrow.up", label: "Sdílet", lift: HeaderIcon.shareLift, action: share) }
            Button(action: settings) { AvatarView(size: 37) }
                .buttonStyle(.plain)
                .padding(.leading, 9.5)
                .accessibilityLabel("Profil a nastavení")
        }
        .padding(.leading, 4)
        .padding(.trailing, (TabChrome.height - 37) / 2)
        .frame(height: TabChrome.height)
        .chromeGlass(in: Capsule())
        .chromeShadow(0.08, radius: 6, y: 2)
        // Sized first in the pinned bar: the day beside it takes what is left (DayCapsule).
        .fixedSize()
        .layoutPriority(1)
    }
}

extension HeaderCapsule where Extra == EmptyView {
    init(share: (() -> Void)? = nil, coach: @escaping () -> Void, settings: @escaping () -> Void) {
        self.init(share: share, coach: coach, settings: settings) { EmptyView() }
    }
}

/// The height of the tab header's capsule and of the day in the pinned bar.
enum TabChrome {
    static let height: CGFloat = 48
}

/// One icon in the tab header's glass capsule (HeaderCapsule).
struct HeaderIcon: View {
    /// Space on each side of the symbol: with the symbols' own sides a visible
    /// gap of 18 pt between two icons.
    static let padding: CGFloat = 6.5
    /// The share symbol's box sits low, its arrow tip is thin: drawn at the
    /// centre it looked lower than Kouč and the barcode (Petr, 2026-10-26).
    /// Raised so its top meets theirs (measured 1.2 pt low on build 227).
    static let shareLift: CGFloat = 1.5
    let systemImage: String
    let label: String
    var lift: CGFloat = 0
    var action: () -> Void = {}

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .scaledFont(19, weight: .medium)
                .foregroundStyle(Palette.ink)
                .offset(y: -lift)
                .padding(.horizontal, Self.padding)
                .frame(height: 42)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.tr(label))
    }
}

/// What the tab header's Sdílet, Kouč and account buttons open (RootView).
struct TabActions {
    var share: () -> Void = {}
    var coach: () -> Void = {}
    var settings: () -> Void = {}
}

private struct TabActionsKey: EnvironmentKey { nonisolated(unsafe) static let defaultValue = TabActions() }

extension EnvironmentValues {
    var tabActions: TabActions {
        get { self[TabActionsKey.self] }
        set { self[TabActionsKey.self] = newValue }
    }
}

/// How far the day arrows go: not past today; Food goes two weeks ahead for
/// planned and copied meals (DayBar, the day swipe).
@MainActor
enum DayNavigator {
    static func canGoForward(model: AppModel, date: String, ahead: Bool) -> Bool {
        guard ahead else { return model.selectedDate != nil }
        let last = AppModel.shift(AppModel.localDate(Date()), by: AppModel.foodDaysAhead) ?? date
        return date < last
    }
}

/// The day in the pinned glass bar of Dnes, Zdraví and Jídlo once their
/// header has scrolled away: "‹ Dnes, st 14. 10. ›", and an earlier (or
/// later) day tinted, with "Dnes" next to it.
struct DayBar: View {
    @Environment(AppModel.self) private var model
    let date: String
    var ahead = false

    var body: some View {
        DayCapsule(date: date, today: model.demo ? (model.today?.date ?? date) : AppModel.localDate(Date()),
                   canGoForward: DayNavigator.canGoForward(model: model, date: date, ahead: ahead),
                   move: { offset in Task { await model.showDay(offset: offset, ahead: ahead) } },
                   showToday: { Task { await model.showToday() } })
            .disabled(model.demo || model.dayLocked)
    }
}

/// The glass "‹ Po 12. 10. ›" of the tabs' pinned bars, with "Dnes" next to
/// it on another day (DayBar, and the calendar's day on Trénink).
struct DayCapsule: View {
    @Environment(AppModel.self) private var model
    let date: String
    let today: String
    var canGoForward = true
    let move: (Int) -> Void
    let showToday: () -> Void

    var body: some View {
        // The bar must fit beside the header capsule on every day, date length
        // and text size (Petr 2026-12-11: "Yesterday, Thu, Dec 10" and Today
        // pushed the profile off the screen): the longest version that fits.
        ViewThatFits(in: .horizontal) {
            bar(Fmt.dayShort(date, today: today), todayText: true)
            bar(Fmt.dayShort(date, today: today, word: false), todayText: true)
            bar(date == today ? L10n.tr("Dnes") : Fmt.dayMonthShort(date), todayText: true)
            // The largest text sizes: the date shrinks rather than push the profile out.
            bar(date == today ? L10n.tr("Dnes") : Fmt.dayMonthShort(date), todayText: false, fixed: false)
        }
        // While the sync pill shows (RootView), it takes the day's place.
        .opacity(model.syncStatus == nil ? 1 : 0)
    }

    private func bar(_ label: String, todayText: Bool, fixed: Bool = true) -> some View {
        ChromeGlassGroup(spacing: 4) {
            HStack(spacing: 8) {
                HStack(spacing: 0) {
                    Button { move(-1) } label: {
                        Image(systemName: "chevron.left").frame(width: 30, height: TabChrome.height).contentShape(Rectangle())
                    }
                    .accessibilityLabel("Předchozí den")
                    // Never "Thu, O…" beside the Today button (review 2026-11-25):
                    // a shorter version is picked instead.
                    Text(verbatim: label)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.ink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .fixedSize(horizontal: fixed, vertical: false)
                    Button { move(1) } label: {
                        Image(systemName: "chevron.right").frame(width: 30, height: TabChrome.height).contentShape(Rectangle())
                    }
                    .opacity(canGoForward ? 1 : 0.25)
                    .disabled(!canGoForward)
                    .accessibilityLabel("Další den")
                }
                .scaledFont(13, weight: .semibold)
                .foregroundStyle(Palette.muted)
                .buttonStyle(.plain)
                .padding(.horizontal, 2)
                .background(date == today ? Color.clear : Palette.amberSoft.opacity(0.85), in: Capsule())
                .chromeGlass(in: Capsule())
                .chromeShadow(0.08, radius: 6, y: 2)
                if date != today {
                    ChromeButton(systemImage: "calendar", label: "Dnes", text: todayText ? "Dnes" : nil, height: TabChrome.height, action: showToday)
                }
            }
        }
    }
}

struct ReadinessHero: View {
    let readiness: TodaySnapshot.Readiness
    /// The shown day, for when the score comes (ReadinessLearning).
    var date: String = ""
    var nightMissing = false
    var isToday = true
    /// No watch or ring (audit 14.2): say where readiness comes from instead of waiting for a night.
    var noWearable = false
    /// The First days card under it counts the nights (A1 part b): no learning headline here.
    var learningInCard = false
    /// Today: how long until hard training is fine again, beside the number.
    var recovery: RecoveryTime? = nil
    /// The sample day: its recovery hours as they came, not counted from this moment.
    var sample = false
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The setup on this phone (FirstDays) and the day the first number showed:
    /// a new athlete's first Readiness says where it comes from (part O).
    @AppStorage(FirstDays.sinceKey) private var setupSince: Double = 0
    @AppStorage(FirstDays.firstScoreKey) private var firstScoreDay = ""

    /// Today, within two weeks of the setup.
    private var newAthlete: Bool {
        isToday && setupSince > 0 && Date().timeIntervalSince1970 - setupSince < Double(FirstDays.days) * 86_400
    }
    private var setupDay: String { AppModel.localDate(Date(timeIntervalSince1970: setupSince)) }

    var body: some View {
        Group {
            if readiness.score == nil, learningInCard {
                // The First days card right under it says the rest.
                RouteLink(route: .readiness, part: true) {
                    Text("Připravenost").font(Typo.heading(26, relativeTo: .title2)).foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                }
            } else {
                card
            }
        }
        // Also when the number comes in while Today is open.
        .onChange(of: readiness.score, initial: true) { _, score in
            if newAthlete, score != nil, firstScoreDay.isEmpty { firstScoreDay = date }
        }
    }

    /// Larger text: the halves under each other, so "if green" is never cut.
    private var stacked: Bool { typeSize >= .xLarge }

    private var card: some View {
        Group {
            if let score = readiness.score {
                VStack(alignment: .leading, spacing: 0) {
                    let halves = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14)) : AnyLayout(HStackLayout(spacing: 12))
                    halves {
                        RouteLink(route: .readiness, part: true) { scoreHalf(score) }
                        if let recovery = recovery?.short(zone: readiness.zone, sample: sample) {
                            if !stacked { Rectangle().fill(Palette.hairline).frame(width: 1, height: 56) }
                            RouteLink(route: .recoveryTime, part: true) { recoveryHalf(recovery) }
                        }
                    }
                    if noteLine != nil || !extraNotes.isEmpty { RouteLink(route: .readiness, part: true) { notes } }
                }
                .padding(.horizontal, 14).padding(.vertical, 14)
            } else {
                RouteLink(route: .readiness, part: true) { waiting }
                    .padding(16)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 22)
        .shadow(color: .black.opacity(0.05), radius: 15, y: 10)
    }

    /// The number beside its ring (approved look-today): the ring in the zone's
    /// colour, ink with temperature/breathing signs or a pause.
    private func scoreHalf(_ score: Int) -> some View {
        let word = ReadinessText.verdictWord(readiness.zone, key: readiness.numbersLine)
        let color = word?.1 ?? Palette.ink
        return half(title: "Připravenost", value: String(score), note: ReadinessText.shortWord(readiness.zone, key: readiness.numbersLine, off: readiness.numbersOff)) {
            ZStack {
                Circle().stroke(Palette.track, lineWidth: 4)
                Circle().trim(from: 0, to: max(0.02, min(1, Double(score) / 100)))
                    .stroke(color, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Image(systemName: "waveform.path.ecg").font(.system(size: 15, weight: .medium)).foregroundStyle(color)
            }
        }
    }

    private func recoveryHalf(_ words: (value: String, note: String)) -> some View {
        half(title: "Regenerace", value: words.value, note: words.note) {
            ZStack {
                Circle().fill(Palette.track)
                Image(systemName: "water.waves").font(.system(size: 18, weight: .medium)).foregroundStyle(Palette.green)
            }
        }
    }

    private func half(title: String, value: String, note: String?, @ViewBuilder icon: () -> some View) -> some View {
        HStack(spacing: 10) {
            icon().frame(width: 42, height: 42).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: L10n.tr(title)).font(Typo.small.weight(.medium)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.8)
                Text(verbatim: value).font(Typo.number(32)).foregroundStyle(Palette.ink).lineLimit(1).minimumScaleFactor(0.6)
                if let note {
                    Text(verbatim: note).font(Typo.caption).foregroundStyle(Palette.muted)
                        .lineLimit(3).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// Under the number: what is off (D-DNES-2, only for today; what to do is
    /// the coach card's alone), a short night, a number that may still move,
    /// a new athlete's first one. Nothing on a usual day.
    private var notes: some View {
        VStack(alignment: .leading, spacing: 4) {
            Rectangle().fill(Palette.hairline).frame(height: 1).padding(.bottom, 6)
            if let noteLine {
                Text(verbatim: noteLine).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("today.verdict")
            }
            ForEach(extraNotes, id: \.self) { note in
                Text(verbatim: note).font(Typo.small).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.top, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var noteLine: String? { ReadinessText.noteLine(readiness.numbersLine, off: readiness.numbersOff) }

    private var extraNotes: [String] {
        var out: [String] = []
        if readiness.flags?.contains("short_night") == true { out.append(L10n.tr("Krátká noc: méně než 3 hodiny spánku.")) }
        if readiness.provisional == true { out.append(provisionalLine) }
        if newAthlete, date == setupDay, let nights = readiness.pastNights, nights > 0 {
            // The watch's history made it on day 1 (screen 02-todayh).
            out.append(L10n.plural("Z minulé noci a tvých předchozích %lld nocí", nights))
        } else if newAthlete, firstScoreDay == date {
            // Learnt from scratch: the day the number first comes.
            out.append(L10n.tr("Tvoje první Připravenost. Klepni a uvidíš, jak funguje."))
        }
        return out
    }

    /// No number: learning, no watch or ring, no night yet.
    private var waiting: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Připravenost").font(Typo.body).foregroundStyle(Palette.muted)
            if let days = readiness.learningDays {
                ReadinessLearning(days: days)
            } else if noWearable {
                NoWearableText()
            } else if readiness.flags?.contains("no_night") == true && (!isToday || Calendar.current.component(.hour, from: Date()) >= 12) {
                // Today from noon on: the night is not coming any more.
                Text("Bez zaznamenané noci")
                    .font(Typo.heading(34, relativeTo: .largeTitle))
                    .foregroundStyle(Palette.ink)
                    .padding(.top, 8)
                Text(newAthlete ? "Nos dnes v noci hodinky nebo prsten, číslo přijde zítra ráno." : "Připravenost i HRV se počítají ze spánku, ten z té noci chybí. Klidový tep najdeš níže.")
                    .font(Typo.small).foregroundStyle(Palette.muted)
            } else {
                Text(nightMissing && isToday ? "Čeká na dnešní noc" : "Zatím bez čísla")
                    .font(Typo.heading(34, relativeTo: .largeTitle))
                    .foregroundStyle(Palette.ink)
                    .padding(.top, 8)
                Text(nightMissing && isToday
                     ? "Ukáže se, až hodinky nahrají dnešní spánek. Předchozí den uvidíš, když přejedeš doprava nebo klepneš na den v týdnu nahoře."
                     : "Připravenost potřebuje aspoň 14 dní HRV nebo klidového tepu.")
                    .font(Typo.small).foregroundStyle(Palette.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// Why the number may still move: a new data source without 14 days of its own.
    private var provisionalLine: String {
        if let days = readiness.provisionalDays, days > 0 {
            return L10n.plural("Orientační: nový zdroj dat, zpřesní se za %lld dní.", days)
        }
        return L10n.tr("Orientační: nový zdroj dat, číslo se ještě zpřesní.")
    }
}

/// Readiness without a watch or ring (audit 14.2), on Today, the Health card
/// and the readiness detail: no number is coming, and the advice still works.
struct NoWearableText: View {
    var title: Font = Typo.heading(34, relativeTo: .largeTitle)

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Bez hodinek nebo prstenu")
                .font(title)
                .foregroundStyle(Palette.ink)
                .padding(.top, 8)
            // One voice (A1 part b): the coach plans; the Connect a device button sits under it.
            Text("Hodinky nebo prsten počítají připravenost z HRV, klidového tepu a spánku. Bez nich kouč plánuje podle tvého tréninku a zátěže.")
                .font(Typo.small).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// A new athlete's first two weeks (Petr, 2026-11-01): instead of "Zatím bez
/// čísla", readiness says it is learning their usual range, with a segment for each
/// of the 14 days it needs and how many it has.
/// Also on the Health screen's readiness card.
struct ReadinessLearning: View {
    let days: Int
    var title: Font = Typo.heading(34, relativeTo: .largeTitle)

    /// Today counts (src/recovery-model.js), so day 14 still has no number:
    /// it comes with tomorrow's night (TF 667 read "Day 14 of 14" as a contradiction).
    private var shown: Int { min(14, max(1, days)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Aurin se učí, co je u tebe obvyklé")
                .font(title)
                .foregroundStyle(Palette.ink)
                .padding(.top, 8)
            HStack(spacing: 4) {
                ForEach(0..<14, id: \.self) { i in
                    Capsule()
                        .fill(i < shown ? Palette.ink : Palette.track)
                        .frame(height: 8)
                }
            }
            .padding(.top, 16)
            .accessibilityHidden(true)
            // Part O (screen 03-todayn): the day, then why there is no number yet.
            (Text(L10n.f("Den %@ ze 14.", String(shown))).fontWeight(.semibold).foregroundStyle(Palette.ink)
             + Text(" ") + Text(shown >= 14 ? L10n.tr("Připravenost uvidíš zítra ráno.") : L10n.tr("Připravenost se ukáže, až bude mít Aurin dva týdny tvého spánku.")).foregroundStyle(Palette.secondary))
                .font(Typo.small)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        }
    }
}

/// "Jak se dnes cítíš?" under the readiness: one tap (src/morning-checkin.js).
/// The answer can only lower the readiness, for Today and the coach alike.
/// Tapping the chosen one again clears it. The same three answers as Today's
/// question (TodayHero); Nemoc is the status or the Journal, never this question.
/// On Today it goes away once answered; the readiness detail keeps it, so the
/// answer can be changed there.
struct MorningCheckinCard: View {
    @Environment(AppModel.self) private var model
    let feeling: String?
    var keepAnswered = false
    var top: CGFloat = 0
    @State private var chosen: String?
    @State private var saving = false
    @State private var answers = 0

    init(feeling: String?, keepAnswered: Bool = false, top: CGFloat = 0) {
        self.feeling = feeling
        self.keepAnswered = keepAnswered
        self.top = top
        _chosen = State(initialValue: feeling)
    }

    struct Option: Identifiable {
        let id: String
        let symbol: String
        let label: String
    }

    static let options: [Option] = [
        Option(id: "fresh", symbol: "⚡️", label: "Svěží"),
        Option(id: "normal", symbol: "🙂", label: "Normál"),
        Option(id: "tired", symbol: "🥱", label: "Unavený")
    ]

    var body: some View {
        if keepAnswered || chosen == nil || saving {
            card.padding(.top, top)
        } else {
            // Holds onChange while the card is gone, so clearing the answer
            // elsewhere brings it back.
            Color.clear.frame(height: 0)
                .onChange(of: feeling) { _, new in chosen = new }
        }
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Jak se dnes cítíš?").font(Typo.small).foregroundStyle(Palette.muted)
            HStack(spacing: 8) {
                ForEach(Self.options) { (option: Option) in
                    let on: Bool = chosen == option.id
                    Button { Task { await choose(on ? nil : option.id) } } label: {
                        VStack(spacing: 4) {
                            Text(verbatim: option.symbol).scaledFont(22)
                            Text(L10n.tr(option.label)).font(.footnote.weight(.semibold))
                                .foregroundStyle(on ? Palette.onButton : Palette.ink)
                                .lineLimit(1).minimumScaleFactor(0.8)
                        }
                        .frame(maxWidth: .infinity).frame(height: 60)
                        .background(on ? Palette.button : Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(saving)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
        .onChange(of: feeling) { _, new in chosen = new }
        .sensoryFeedback(.impact(weight: .light), trigger: answers)
    }

    private func choose(_ id: String?) async {
        let before = chosen
        chosen = id
        saving = true
        answers += 1
        defer { saving = false }
        do {
            try await model.setMorningCheckin(id)
        } catch {
            chosen = before
            model.notice = error.localizedDescription
        }
    }
}

/// One line at the foot of a Today card whose part the server could not load
/// this time, with a new try; the card keeps its place.
struct PartUnavailableNote: View {
    @Environment(AppModel.self) private var model
    let text: LocalizedStringKey

    var body: some View {
        HStack(spacing: 10) {
            Text(text).font(Typo.caption).foregroundStyle(Palette.muted).lineLimit(1).minimumScaleFactor(0.8)
            Button {
                Task { await model.refresh() }
            } label: {
                Label("Zkusit znovu", systemImage: "arrow.clockwise").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink)
            }
            .buttonStyle(.plain)
            .disabled(model.loading)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
    }
}

/// A whole card that opens another tab (Jídlo on Today).
struct TabLinkCard<Label: View>: View {
    @Environment(AppModel.self) private var model
    let tab: AppTab
    @ViewBuilder var label: Label

    var body: some View {
        Button { model.tab = tab } label: { label }
            .buttonStyle(PressableCardStyle())
    }
}

/// "Plán dne" without a bedtime: no alarm and no recorded nights yet.
struct BedtimeSetupCard: View {
    var body: some View {
        Card {
            HStack(spacing: 12) {
                Image(systemName: "moon.zzz").scaledFont(20).foregroundStyle(Palette.indigo)
                Text("Kdy jít spát?").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(12, weight: .semibold).foregroundStyle(Palette.faint)
            }
        }
    }
}

// MARK: - Connections

/// A data source that stopped working (Google or Intervals.icu refused the
/// stored access, or Google permissions are missing), with a way to connect
/// it again right here. The problems come with Today; after connecting here
/// the card asks the connections itself until Today loads again.
struct ConnectionProblemCard: View {
    @Environment(AppModel.self) private var model
    @State private var checked: [ConnectionsResponse.Provider]?
    @State private var connecting: ConnectTarget?

    private var problems: [ConnectionsResponse.Provider] {
        checked ?? (model.today?.connectionProblems ?? []).map(\.asProvider)
    }

    var body: some View {
        // A stack, not a Group: on an empty Group the task never runs.
        VStack(spacing: 0) {
            if !problems.isEmpty {
                Card {
                    WidgetHeader(title: "Propojení", color: Palette.rust)
                    ForEach(problems) { provider in
                        HStack(spacing: 12) {
                            Image(systemName: "exclamationmark.triangle.fill").scaledFont(16).foregroundStyle(Palette.rust)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(provider.name ?? provider.id).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                                if let problem = provider.problemText {
                                    Text(problem).font(Typo.caption).foregroundStyle(Palette.muted)
                                }
                            }
                            Spacer(minLength: 8)
                            Button { start(provider.id) } label: {
                                // The same words as the service's page in Settings.
                                Text(provider.needsReconnect != true && !(provider.missingPermissions ?? []).isEmpty ? "Povolit chybějící" : "Připojit znovu")
                                .font(.footnote.weight(.semibold)).foregroundStyle(Palette.onButton)
                                .padding(.horizontal, 14).frame(height: 34)
                                .background(Palette.button, in: Capsule())
                                .tapTarget(width: 44, height: 34)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.top, 20)
            }
        }
        .onChange(of: model.todayRevision) { checked = nil }
        .onReceive(NotificationCenter.default.publisher(for: ConnectionProblems.name)) { note in
            if let found = note.object as? [ConnectionsResponse.Provider] { withMotion { checked = found } }
        }
        .sheet(item: $connecting) { target in ServiceConnectSheet(target: target) { await load() } }
    }

    private func load() async {
        guard !model.demo, let response = try? await model.api.connections() else { return }
        withMotion { checked = response.providers.filter(\.needsAttention) }
    }

    /// The service's connect screen (ServiceConnectSheet), the same as in Zdroje dat.
    private func start(_ provider: String) {
        connecting = ConnectTarget(id: provider)
    }
}

/// A tab before its first data (UX review 2026-12-10, point 3): the header
/// (and on Today the week) at once, quiet placeholders where the cards come,
/// or the error as a card with "Zkusit znovu". Never a bare spinner, and the
/// coach and Settings stay a tap away.
struct TabWaiting: View {
    @Environment(AppModel.self) private var model
    let message: String?
    var week = false
    var coach: () -> Void
    var settings: () -> Void
    var retry: () async -> Void

    var body: some View {
        PageScroll {
            VStack(alignment: .leading, spacing: 0) {
                TabHeader(date: model.shownDay, coach: coach, settings: settings)
                if week { WeekStrip(date: model.shownDay).padding(.top, 14) }
                if let message {
                    Card { RetryRow(message: message, retry: retry) }
                        .padding(.top, 24)
                } else {
                    VStack(spacing: 12) {
                        ForEach(0..<3, id: \.self) { i in
                            RoundedRectangle(cornerRadius: 22, style: .continuous)
                                .fill(Palette.card.opacity(0.6))
                                .frame(height: i == 0 ? 180 : 120)
                        }
                    }
                    .padding(.top, 24)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(verbatim: L10n.tr("Načítám…")))
                }
            }
            .padding(.horizontal, PageGrid.margin)
            .padding(.top, 16)
            .padding(.bottom, PageGrid.tabBottom)
        }
    }
}

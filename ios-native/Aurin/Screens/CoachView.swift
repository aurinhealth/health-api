import SwiftUI
import PhotosUI
import UserNotifications

/// The AI coach (approved screen coach-chat): the greeting and the day, topics
/// above the field, then the chat with the two lights and its name on top. The
/// coach's words stand bare, the athlete's in a green bubble. Answers stream in as they
/// are written; changes the coach proposes wait for Confirm on a card.
struct CoachView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// The screen the coach was opened from and the day it shows (src/assistant-app-context.js).
    var view = "today"
    var date: String? = nil
    /// Opened from a detail ("✦ Kouč"): what the athlete asks about (CoachFromDetail.swift).
    var subject: CoachSubject? = nil
    /// Opened from the coach's push: the chat it answered in.
    var openChat: Int? = nil
    /// Told the conversation's id once the server has one, so the caller can open it again.
    var keepChat: (Int) -> Void = { _ in }
    /// A question sent as soon as the chat opens ("Make it lighter" on the workout card).
    var ask: String? = nil
    /// Opened from Today's week card: its chat, never a temporary one.
    var week = false
    /// The week's chat is on its way: said on the opening, which would look empty.
    @State private var openingWeek: Bool
    @State private var messages: [Bubble] = []
    @State private var chatId: Int?
    /// Dočasný chat (Petr 2026-11-07): the coach reads what he knows but keeps
    /// nothing of it; not listed, and deleted when the athlete leaves it.
    @State private var ghost = false
    @State private var input = ""
    @State private var sending = false
    /// A step of the Sunday proposal for next week is on its way.
    @State private var weekBusy = false
    /// Proposals whose Potvrdit or Odmítnout is on its way: a second tap does nothing.
    @State private var deciding: Set<Int> = []
    @State private var progress: String?
    /// When the question went: the seconds under it and "Odpověď za 8 s".
    @State private var askedAt: Date?
    @State private var error: String?
    /// The connection dropped while the server went on with the answer: the
    /// chat it is saved in and the newest stored message before it (audit 23.1).
    @State private var unfinished: (chat: Int, after: Int)?
    @State private var loadingAnswer = false
    @State private var needsConsent = false
    /// The coach needs Aurin Pro (402): the offer instead of an error.
    @State private var needsSubscription = false
    /// The question that asked for Pro or the AI consent: sent again once it has it.
    @State private var unsent: (bubble: UUID, text: String, photo: UIImage?, replyTo: Int?)?
    /// One photo for the next message, taken or picked next to the field.
    @State private var photo: UIImage?
    /// The photo of a message that got no answer, for its Try again.
    @State private var failedPhoto: UIImage?
    @State private var cameraOpen = false
    @State private var galleryOpen = false
    @State private var galleryItem: PhotosPickerItem?
    @State private var home: CoachesSnapshot?
    /// The side panel with the conversations, from ☰.
    @State private var showChats = false
    /// False once another conversation is opened from the panel: it is not about `subject`.
    @State private var aboutSubject = true
    @State private var showMemory = false
    /// The coach's own message was asked for on this opening (openPosted).
    @State private var askedPosted = false
    /// The message a search result opened the chat at: scrolled to and ringed for a moment.
    @State private var found: UUID?
    /// This week's messages to the coach (src/coach-allowance.js); nil for the owner.
    @State private var allowance: CoachAllowance?
    /// Used up and this conversation can't go on: the card and a dimmed field.
    @State private var usedUp = false
    /// The open chat was written in the last 30 minutes: it may go on with the week used up (audit K14).
    @State private var runningChat = false
    /// Packs of extra messages can be bought (the App Store is set up on the server).
    @State private var packsOnSale = false
    @State private var morePacks = false
    /// The answer whose thumb went down: the short panel with the reasons.
    @State private var dislikedAnswer: Bubble?
    /// The thumb down waiting in that panel: saved with the reason on Send, or
    /// without one when the panel is closed (one request, so no reason is lost).
    @State private var pendingDown: (bubble: UUID, before: String?)?
    /// "Report this answer…" in that panel: Nahlásit problém with the answer, once the panel is closed.
    @State private var reportAfterPanel: String?
    @State private var reporting: ReportedAnswer?
    @FocusState private var focused: Bool
    /// The topic tapped on the opening: its three questions instead of the cards.
    @State private var topic: CoachTopic?
    /// Aurin Pro (or the pilot): nil until known, the strip above the field only when false.
    @State private var hasPro: Bool?
    /// A data question put in the field with its arrow: sent unchanged, it is still answered from data.
    @State private var filled: CoachTopicPrompt?
    /// The answer on its way: Stop cancels it.
    @State private var answering: Task<Void, Never>?
    /// The question just asked: it goes to the top of the screen, its answer under it.
    @State private var asked: UUID?
    /// The athlete scrolled since that question: a longer answer doesn't pull the chat back.
    @State private var scrolled = false
    /// The open chat's name; a new one is called by its first question, as the server names it.
    @State private var chatTitle: String?
    /// Reads an answer aloud with the iPhone's voice.
    @State private var reader = CoachReader()

    init(view: String = "today", date: String? = nil, subject: CoachSubject? = nil, openChat: Int? = nil,
         keepChat: @escaping (Int) -> Void = { _ in }, ask: String? = nil, week: Bool = false, preview: [Bubble] = [], previewUsedUp: Bool = false, previewReading: UUID? = nil) {
        self.view = view
        self.date = date
        self.subject = subject
        self.openChat = openChat
        self.keepChat = keepChat
        self.ask = ask
        self.week = week
        _openingWeek = State(initialValue: week)
        // Snapshot tests draw a chat without asking the server.
        _messages = State(initialValue: preview)
        _usedUp = State(initialValue: previewUsedUp)
        if let previewReading { _reader = State(initialValue: CoachReader(reading: previewReading)) }
    }

    struct Bubble: Identifiable, Equatable {
        let id = UUID()
        let mine: Bool
        var text: String
        var actions: [CoachAction] = []
        var decided: [Int: String] = [:]
        /// How a workout proposal stands, and what its day held before Confirm ("": nothing).
        var states: [Int: CoachProposalLine.State] = [:]
        var replaced: [Int: String] = [:]
        /// The athlete stopped the answer.
        var stopped = false
        /// A decision that didn't go through: the error, with Confirm and Not now still there.
        var failedActions: [Int: String] = [:]
        /// A confirmed change of a done activity that "Vrátit" can take back.
        var undo: [Int: String] = [:]
        /// The quick change a workout card is waiting for (Kratší, Lehčí…).
        var adjusting: [Int: String] = [:]
        var visuals: [String] = []
        var memory: [CoachMemoryChip] = []
        /// Food read from a sentence, waiting for "Zapsat"; `logged` once decided.
        var food: FoodDraft? = nil
        var logged: String? = nil
        var loggedOK = false
        /// The photo sent with this question; a reopened chat has only `photoMark`.
        var photo: UIImage? = nil
        var photoMark = false
        /// The seconds the answer took, for one given while the chat was open.
        var answeredIn: Int? = nil
        /// The coach's thinking steps for an answer given while the chat was open.
        var steps: [CoachStep] = []
        /// The stored answer on the server, which its thumb points to.
        var serverId: Int? = nil
        /// When the answer came: the time under the last one.
        var at: Date? = nil
        /// "up" or "down".
        var rating: String? = nil
        /// The athlete's message got no answer: why, and Try again under it.
        var failed: String? = nil
        /// The data question that failed: Try again asks the data again, not the AI.
        var prompt: CoachTopicPrompt? = nil
        /// What the answer was made from, small under it (a live answer only).
        var sources: AssistantResult.Sources? = nil
        /// The done workout or the nights against a year ago under it (a live answer only).
        var cards: CoachAnswerCards? = nil
        /// The chips of the server's question under this message (ChatDetail.question): one tap answers.
        var chips: [String] = []
        /// 2–3 short follow-up questions the coach suggests under a live answer (followUps).
        var followUps: [String] = []
        /// The coach's Sunday message: the week's card under it (ChatDetail.card).
        var week: WeekSummary? = nil
        /// The proposal for next week this reply brought (src/coach-sunday-week.js).
        var weekDraft: WeekDraft? = nil
        /// The race-week message: its chips (without the tapped ones) open the
        /// fuel or pacing card here; a bubble with `raceCard` is that card.
        var raceWeek: RaceWeek? = nil
        var raceCard: Int? = nil
        var raceTapped: Set<Int> = []
        /// An answer from the athlete's own data (no AI): its card instead of words.
        var data: DataAnswer.Card? = nil
    }

    /// The answer sent to Nahlásit problém.
    struct ReportedAnswer: Hashable { let text: String }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    let old = superseded
                    // Lazy: a long chat lays out only the bubbles on screen.
                    LazyVStack(alignment: .leading, spacing: 18) {
                        if messages.isEmpty {
                            if openingWeek {
                                CoachThinkingRow(text: L10n.tr("Načítám týden…"), since: nil)
                            } else if let current {
                                CoachOpening(subject: current)
                            } else {
                                CoachDayOpening(words: dayWords, ghost: ghost, small: topic != nil)
                                // Missed sessions this week: the same offer as Today and Training (Petr 2026-12-07).
                                if topic == nil, let recalc = model.weekRecalc { WeekRecalcCard(recalc: recalc) }
                            }
                        } else if let subject = current { CoachSubjectCard(subject: subject) }
                        ForEach(messages) { bubble in
                            BubbleView(bubble: bubble,
                                       last: bubble.id == lastAnswer?.id && !sending,
                                       writing: sending && bubble.id == messages.last?.id,
                                       rate: canRate(bubble) ? { rating in rateTapped(bubble.id, rating) } : nil,
                                       decide: { action, confirm in Task { await decide(action, confirm: confirm, in: bubble.id) } },
                                       confirmSports: { action, sports in Task { await decide(action, confirm: true, sports: sports, in: bubble.id) } },
                                       retry: { retry(bubble) },
                                       undoMemory: { chip in Task { await undo(chip, in: bubble.id) } },
                                       decideMemory: { chip, yes in Task { await decide(chip, yes, in: bubble.id) } },
                                       undoAction: { action in Task { await undo(action, in: bubble.id) } },
                                       reopen: { action in Task { await reopen(action, in: bubble.id) } },
                                       superseded: old, deciding: deciding,
                                       start: startWorkout,
                                       adjust: { action, chip, date in Task { await adjust(action, chip: chip, date: date, in: bubble.id) } },
                                       logFood: { items, meal in Task { await logFood(items, meal: meal, in: bubble.id) } },
                                       openPlan: openPlan,
                                       found: bubble.id == found,
                                       answer: sending ? nil : { chip in answer(chip, to: bubble.serverId) },
                                       raceChip: { chip in showRace(chip, from: bubble.id) },
                                       week: weekHooks(bubble),
                                       proDot: hasPro == false,
                                       openRoute: { route in dismiss(); model.open(route) },
                                       training: model.training, today: today,
                                       askWhy: sending || usedUp || bubble.id != messages.last?.id ? nil : { why in input = why; Task { await send() } },
                                       askFollowUp: sending || usedUp ? nil : { q in input = q; Task { await send() } })
                                .id(bubble.id)
                        }
                        // One line of what the coach does now, until the answer and its card are there.
                        if let progress, sending {
                            CoachThinkingRow(text: messages.last?.steps.last(where: \.running)?.title ?? progress, since: askedAt).id("thinking")
                        }
                        if needsConsent { consentCard }
                        if needsSubscription { AISubscriptionCard { showPro() } }
                        if usedUp {
                            // The app's voice, not the coach's (D-KOUC-2), and no number (Petr, step 5).
                            CoachSystemLine(text: L10n.tr(CoachAllowance.tomorrow(allowance?.resetsOn) ? "Zprávy na tento týden jsi vyčerpal. Nové přijdou zítra." : "Zprávy na tento týden jsi vyčerpal. Nové přijdou v pondělí."))
                            CoachUsedUpCard(more: packsOnSale ? { morePacks = true } : nil)
                        }
                        if let error { CoachSystemLine(text: error) }
                        if unfinished != nil, !sending { loadAnswerButton }
                        Color.clear.frame(height: 1).id("end")
                    }
                    .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 20)
                }
                .scrollDismissesKeyboard(.interactively)
                // A new message or a longer answer moves the chat; a tap on a card in it doesn't.
                .onChange(of: messages) { before, now in
                    if let found { proxy.scrollTo(found, anchor: .center) } else if before.count != now.count || sending && !scrolled && !UIAccessibility.isVoiceOverRunning { follow(proxy) }
                }
                .onChange(of: sending) { if !scrolled { follow(proxy) } }
                .onChange(of: asked) { scrolled = false }
                .simultaneousGesture(DragGesture().onChanged { _ in if !scrolled { scrolled = true } })
            }
            .safeAreaInset(edge: .top, spacing: 0) { header }
            .safeAreaInset(edge: .bottom, spacing: 0) { bottomArea }
            .background { CoachBackground() }
            // The chat has its own header; the pages opened from it have the system's.
            .toolbar(.hidden, for: .navigationBar)
            // A workout card in the chat opens its detail here; Back returns to the chat.
            .appRoutes()
            .fullScreenCover(isPresented: $cameraOpen) {
                CameraPicker { image in
                    cameraOpen = false
                    if let image { photo = image }
                }
                .ignoresSafeArea()
            }
            .photosPicker(isPresented: $galleryOpen, selection: $galleryItem, matching: .images)
            .onChange(of: galleryItem) {
                guard let item = galleryItem else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self), let image = await UIImage.photo(data) { photo = image }
                    galleryItem = nil
                }
            }
            .navigationDestination(isPresented: $showMemory) { CoachMemoryView() }
            .navigationDestination(isPresented: $morePacks) { CoachPacksView() }
            .navigationDestination(item: $reporting) { CoachAnswerReport(answer: $0.text) }
            .sheet(item: $dislikedAnswer, onDismiss: {
                if let down = pendingDown {
                    pendingDown = nil
                    Task { await rate(down.bubble, "down", before: down.before) }
                }
                if let text = reportAfterPanel { reportAfterPanel = nil; reporting = ReportedAnswer(text: text) }
            }) { bubble in
                AnswerFeedbackSheet(send: { reason in
                    let before = pendingDown?.before
                    pendingDown = nil
                    dislikedAnswer = nil
                    Task { await rate(bubble.id, "down", reason: reason, before: before) }
                }, report: {
                    reportAfterPanel = bubble.text
                    dislikedAnswer = nil
                })
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
            }
        }
        // Cards here open in the chat, not on the tab underneath.
        .environment(\.cardZoom, nil)
        .overlay {
            if showChats {
                ChatsPanel(current: chatId, close: { withMotion(.easeOut(duration: 0.25)) { showChats = false } },
                           newChat: {
                               newChat()
                               ghost = defaultGhost
                           },
                           open: { id, message in
                               aboutSubject = id == chatId && aboutSubject
                               leaveGhost()
                               Task { await open(id, at: message) }
                           }, memory: { showMemory = true })
                .motionTransition(.move(edge: .leading))
            }
        }
        .tint(Palette.ink)
        .task {
            guard !model.demo, home == nil else { return }
            if openChat == nil, subject == nil, ask == nil, !week, messages.isEmpty, chatId == nil,
               defaultGhost { ghost = true }
            if let openChat, chatId == nil { await open(openChat) }
            // Today's proposed week showed here: once it is saved, the card goes back to the day.
            if openChat != nil, let start = SundayWeek.start(), latestDraft?.weekStart == ISODay.shift(start, 7) {
                UserDefaults.standard.set(start, forKey: SundayWeek.openedKey)
            }
            if let ask, messages.isEmpty || messages.allSatisfy({ !$0.mine }) { input = ask; await send() }
            home = try? await model.api.coaches(date: AppModel.localDate(Date()))
            await loadAllowance()
        }
        // Back from the message packs: a bought pack opens the field again (audit K13).
        .onChange(of: morePacks) { _, open in
            guard !open, !model.demo else { return }
            Task { await loadAllowance(unlock: true) }
        }
        .task { await openPosted() }
        // The message field sits right on the keyboard, without the keyboard-down bar.
        .onAppear { KeyboardDismiss.noHideBar = true }
        // Closing the coach leaves a temporary chat too.
        .onDisappear { leaveGhost(); reader.stop(); KeyboardDismiss.noHideBar = false }
        // Reading aloud ends with a new question and with another chat.
        .onChange(of: sending) { _, now in if now { reader.stop() } }
        .onChange(of: questions) { reader.stop() }
        .onChange(of: readingHere) { _, here in if !here { reader.stop() } }
        .environment(reader)
    }

    /// How many messages the athlete wrote here.
    private var questions: Int { messages.filter(\.mine).count }
    /// The answer being read is still in the open chat.
    private var readingHere: Bool { messages.contains { $0.id == reader.reading } }

    /// Pro, the message allowance and the packs on sale (GET /app/api/subscription).
    /// With unlock, an allowance no longer used up opens the field again.
    private func loadAllowance(unlock: Bool = false) async {
        guard let status = try? await model.api.subscription() else { return }
        hasPro = status.hasAI || status.mode == "pilot"
        allowance = status.coachAllowance
        packsOnSale = status.packsBuyable == true
        if allowance?.usedUp == true, !runningChat { usedUp = true } else if unlock { usedUp = false }
    }

    /// Nastavení kouče → Výchozí dočasný chat.
    private var defaultGhost: Bool { UserDefaults.standard.bool(forKey: "coach.defaultGhost") }

    /// The last question at the top with its answer under it; anything else at its end.
    private func follow(_ proxy: ScrollViewProxy) {
        guard !messages.isEmpty else { return }
        if let asked, messages.last(where: \.mine)?.id == asked {
            withMotion { proxy.scrollTo(asked, anchor: .top) }
        } else {
            withMotion { proxy.scrollTo("end", anchor: .bottom) }
        }
    }

    /// The chats left, the temporary chat (only before the first message) and ×
    /// right; in a conversation the two lights with the chat's name between them.
    private var header: some View {
        ZStack(alignment: .top) {
            if !messages.isEmpty {
                VStack(spacing: -5) {
                    CoachLights(size: 44, mode: sending ? .thinking : focused ? .typing : .idle)
                    Text(verbatim: chatName).font(Typo.small.weight(.semibold)).foregroundStyle(CoachLook.ink)
                        .lineLimit(1).truncationMode(.tail)
                        .padding(.horizontal, 12).padding(.vertical, 4)
                        .coachGlass(in: Capsule())
                        .frame(maxWidth: 172)
                }
                .accessibilityElement(children: .ignore)
                // VoiceOver says it is an AI (D-KOUC-1).
                .accessibilityLabel(L10n.tr(ghost ? "Dočasný chat, AI kouč" : "Kouč, AI") + (ghost ? "" : ", " + chatName))
                .accessibilityAddTraits(.isHeader)
            }
            HStack(spacing: 10) {
                CoachRoundButton(name: L10n.tr("Konverzace"), action: { focused = false; withMotion(.easeOut(duration: 0.25)) { showChats = true } }) { CoachMenuGlyph() }
                    // Not while an answer streams in: it writes into the current conversation.
                    .disabled(sending)
                Spacer()
                if messages.isEmpty, current == nil {
                    CoachRoundButton(on: ghost, name: L10n.tr("Dočasný chat"), action: { let on = !ghost; newChat(); ghost = on }) {
                        Image(systemName: "timer").scaledFont(18, weight: .medium, cap: .denseCap)
                    }
                    .disabled(sending)
                }
                CoachRoundButton(name: L10n.tr("Zavřít"), action: { dismiss() }) {
                    Image(systemName: "xmark").scaledFont(15, weight: .semibold, cap: .denseCap)
                }
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 8)
        .background {
            // The chat goes out under the header instead of running through it.
            if !messages.isEmpty {
                CoachLook.top.mask(LinearGradient(stops: [.init(color: .black, location: 0.7), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom))
                    .padding(.bottom, -22)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
            }
        }
    }

    private var chatName: String {
        if ghost { return L10n.tr("Dočasný chat") }
        return chatTitle?.nilIfBlank ?? messages.first(where: \.mine)?.text.nilIfBlank ?? L10n.tr("Kouč")
    }

    private var today: String { model.demo ? model.today?.date ?? AppModel.localDate(Date()) : AppModel.localDate(Date()) }

    private var dayWords: CoachDayWords {
        let now = Date()
        return CoachDayWords(displayName: UserDefaults.standard.string(forKey: AppModel.displayNameKey), sessions: todaySessions,
                             headline: home?.morningSummary?.headline, date: today,
                             hour: Calendar.current.component(.hour, from: now))
    }

    /// The workout proposals that a later answer replaced with one for the same day.
    private var superseded: Set<Int> {
        var newer: Set<String> = [], old: Set<Int> = []
        for bubble in messages.reversed() {
            let proposals = bubble.actions.filter { $0.type == "workout" && $0.draftId != nil }
            for a in proposals where newer.contains((a.date ?? "") + (a.sport ?? "")) { old.insert(a.draftId ?? 0) }
            for a in proposals { newer.insert((a.date ?? "") + (a.sport ?? "")) }
        }
        return old
    }

    /// Start workout on a card: the chat closes and the workout starts with 3, 2, 1.
    private func startWorkout(_ date: String) {
        TrainingModeView.startOnOpen = date
        dismiss()
        model.open(.trainingMode(date))
    }

    /// The opening asks the server for the coach's own message, in this order:
    /// the race week, then the week's summary (Sunday from 19:00 to Monday, A2
    /// mockup v2). The question after a training gap is on Welcome back
    /// (WelcomeBackSheet), no longer a chat.
    /// The first one posted (a new chat, once) opens as History would open it.
    private func openPosted() async {
        guard !model.demo, !askedPosted, openChat == nil, subject == nil else { return }
        askedPosted = true
        if week { await openWeek(); return }
        for kind in ["race-week", "week-summary"] {
            guard let id = try? await model.api.postedCoachChat(kind) else { continue }
            // The week's summary is in the chat now: Today's card goes back to the day (SundayWeek).
            if kind == "week-summary", let start = SundayWeek.start() { UserDefaults.standard.set(start, forKey: SundayWeek.openedKey) }
            // Only on the empty opening: a question the athlete already sent stays in its chat.
            if messages.isEmpty, chatId == nil, !sending, !ghost {
                await open(id)
                if kind == "week-summary" { await ownProposal(id) }
            }
            return
        }
    }

    /// The coach's own proposal for next week (Pro) not made yet when the summary was
    /// opened (from the push): it joins the chat as soon as it is there.
    private func ownProposal(_ id: Int) async {
        guard latestDraft == nil, let r = try? await model.api.weekProposal(chat: true), r.week != nil, r.chatId == id else { return }
        WeekProposalState.changed()
        // Not under the athlete's hands: a chat already going on keeps its messages.
        if chatId == id, !sending, !weekBusy, !messages.contains(where: \.mine) { await open(id) }
    }

    /// "Open" on Today's week card. The card stays until the week really showed: closed
    /// meanwhile or without a connection, the next tap opens it.
    private func openWeek() async {
        defer { openingWeek = false }
        do {
            let id = try await model.api.weekChat()
            if let id {
                // A question sent meanwhile stays in its chat.
                guard messages.isEmpty, chatId == nil, !sending, !ghost else { return }
                await open(id)
                guard !messages.isEmpty else { return }
            }
            if let start = SundayWeek.start() { UserDefaults.standard.set(start, forKey: SundayWeek.openedKey) }
            openingWeek = false
            if let id { await ownProposal(id) }
        } catch {
            if !Task.isCancelled { self.error = weekFailed }
        }
    }

    /// Leaving a temporary chat (another chat, a new one, or closing the coach)
    /// deletes it; the server removes one the app never left the night after.
    private func leaveGhost() {
        guard ghost else { return }
        ghost = false
        // An answer still coming would open the left chat again.
        answering?.cancel()
        guard let id = chatId, !model.demo else { return }
        let api = model.api
        Task {
            let background = FinishInBackground("Temporary chat")
            try? await api.deleteChat(id: id)
            background.end()
        }
    }

    // MARK: Parts

    /// Today's workouts, done and planned, for the opening's sentence.
    private var todaySessions: [WeekSession] {
        // The demo's sample day is a fixed date.
        let today = model.demo ? (model.today?.date ?? "") : AppModel.localDate(Date())
        return (model.training?.sessions ?? []).filter { $0.date == today }
    }

    /// The prompts above the field on the opening: the subject's own, or four about the day.
    private var prompts: [String] {
        guard messages.isEmpty, !sending, !usedUp, !needsConsent, !needsSubscription else { return [] }
        if let subject = current { return Array(subject.questions.map(L10n.tr).prefix(4)) }
        return []
    }

    /// The topics on the opening without a subject (the subject has its own questions);
    /// with the week's messages used up under any conversation, only the questions
    /// answered from data (free, no AI). Not while an interrupted answer waits to be loaded:
    /// loadAnswer would take a data answer for it.
    private var showsTopics: Bool {
        (usedUp && unfinished == nil || messages.isEmpty && current == nil) && !openingWeek && !sending && !needsConsent && !needsSubscription && !focused
    }

    /// The main endurance sport of the week, for the topics' questions.
    private var mainSport: String {
        let counts = Dictionary(grouping: (model.training?.sessions ?? []).map(\.sport).filter { ["ride", "run", "swim"].contains($0) }, by: { $0 })
        return counts.max { $0.value.count < $1.value.count }?.key ?? "ride"
    }

    private func topicPrompts(_ topic: CoachTopic) -> [CoachTopicPrompt] {
        let sessions = model.training?.sessions
        // Not loaded yet counts as data: only a known gap leaves a question out (audit K17).
        let prompts = topic.prompts(sport: mainSport, weighs: model.health?.weight != nil,
                             planned: (sessions ?? []).contains { $0.status != "done" },
                             sleeps: model.health.map(CoachTopic.enoughNights) ?? true,
                             hrv: model.health.map { $0.hrv?.series.isEmpty == false || $0.restingHR?.series.isEmpty == false } ?? true,
                             trained: sessions.map { $0.contains { $0.status == "done" && $0.sport != "walk" } } ?? true)
        return CoachTopic.offered(prompts, usedUp: usedUp)
    }

    /// The AI consent with the onboarding's full text (AIConsentCard); the
    /// question that ran into it goes out once it is given.
    private var consentCard: some View {
        AIConsentCard(allow: { try await model.api.allowAI() }, later: {
            // On the opening the questions answered from data return.
            takeBackUnsent()
            dropCards()
        }) {
            model.setAIOff(false)
            needsConsent = false
            error = nil
            // The question that ran into the consent goes out now, no need to type it again.
            await sendUnsent()
        }
    }

    /// The offer; with Pro bought there, the question that ran into it goes out.
    private func showPro() {
        Paywall.present(model) {
            Task {
                await loadAllowance()
                guard hasPro == true, needsSubscription, !sending else { return }
                needsSubscription = false
                // The offer has just asked for the AI consent too: after its "Not now" no second card.
                if model.aiOff { takeBackUnsent() } else { await sendUnsent() }
            }
        }
    }

    /// The question that waited goes out again; a draft typed meanwhile stays in the field.
    private func sendUnsent() async {
        guard let question = unsent else { return }
        guard !usedUp || question.replyTo != nil else { takeBackUnsent(); return }
        unsent = nil
        messages.removeAll { $0.id == question.bubble }
        await send(replyTo: question.replyTo, resend: question.text, resendPhoto: question.photo)
    }

    /// The question that waited goes back to the field, before a draft typed meanwhile.
    private func takeBackUnsent() {
        guard let question = unsent else { return }
        unsent = nil
        messages.removeAll { $0.id == question.bubble }
        input = [question.text, input].filter { !$0.isEmpty }.joined(separator: "\n")
        photo = photo ?? question.photo
    }

    /// Another question or another chat: the Pro offer and the consent belong to the one before.
    private func dropCards() {
        needsConsent = false
        needsSubscription = false
        unsent = nil
    }

    private var hasText: Bool { !input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || photo != nil }

    /// Under the chat: the topics on the opening, how many messages are
    /// left (from 4, AI-4), the field and the line that the coach is an AI.
    private var bottomArea: some View {
        VStack(spacing: 8) {
            if !prompts.isEmpty, !focused {
                CoachPrompts(prompts: prompts) { prompt in input = prompt; Task { await send() } }
                    .padding(.bottom, 6)
            }
            if showsTopics {
                if let topic, !topicPrompts(topic).isEmpty {
                    CoachTopicQuestions(title: topic.title, prompts: topicPrompts(topic), back: { withMotion { self.topic = nil } },
                                        send: { prompt in Task { await ask(prompt) } },
                                        fill: usedUp ? nil : { prompt in input = prompt.text; filled = prompt; focused = true })
                } else {
                    CoachTopicCards(topics: CoachTopic.ordered(known: dayWords.sentence != nil).filter { !topicPrompts($0).isEmpty }) { picked in withMotion { topic = picked } }
                }
            }
            if usedUp {
                Text(CoachAllowance.placeholder(allowance?.resetsOn)).font(Typo.small).foregroundStyle(CoachLook.muted)
            } else if let allowance, allowance.left > 0, allowance.left <= 4 {
                Text(allowance.counter).font(Typo.small).foregroundStyle(CoachLook.muted)
            }
            VStack(spacing: 0) {
                if hasPro == false, !usedUp { CoachProStrip { showPro() }.padding(.horizontal, 12) }
                composer
            }
            // Always in sight (Petr 2026-11-25, AI Act art. 50: the athlete knows an AI answers).
            Text(verbatim: messages.isEmpty ? L10n.pick("Kouč Aurin je AI. Může se splést.", "Aurin Coach is an AI. It can make mistakes.") : L10n.tr("Kouč Aurin je AI"))
                .font(Typo.caption).foregroundStyle(CoachLook.muted)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 14).padding(.top, 6).padding(.bottom, 8)
        .background {
            LinearGradient(stops: [.init(color: CoachLook.back.opacity(0), location: 0), .init(color: CoachLook.back, location: 0.5)], startPoint: .top, endPoint: .bottom)
                .padding(.top, -26)
                .ignoresSafeArea()
                .allowsHitTesting(false)
        }
    }

    /// One glass capsule: + for a photo, the text and the send circle, which is
    /// Stop while the coach answers.
    private var composer: some View {
        let canSend = hasText && !sending && !usedUp
        let stops = sending && answering != nil
        let on = canSend || stops
        return HStack(alignment: .bottom, spacing: 0) {
            photoMenu
            VStack(alignment: .leading, spacing: 8) {
                if let photo { photoThumb(photo).padding(.top, 8) }
                TextField(L10n.tr("Napiš kouči"), text: $input, prompt: Text(L10n.tr("Napiš kouči")).foregroundStyle(CoachLook.muted), axis: .vertical)
                    .font(.callout)
                    .lineLimit(1...5)
                    .focused($focused)
                    .padding(.vertical, 12)
            }
            .padding(.horizontal, 6)
            Button { if stops { stopTapped() } else { Task { await send() } } } label: {
                Image(systemName: stops ? "stop.fill" : "arrow.up").scaledFont(stops ? 13 : 16, weight: .bold, cap: .denseCap)
                    .foregroundStyle(on ? CoachLook.onButton : CoachLook.muted)
                    .frame(width: 38, height: 38)
                    .background(on ? CoachLook.button : CoachLook.soft, in: Circle())
                    .frame(width: 44, height: 44).contentShape(Circle())
            }
            .buttonStyle(.plain)
            .disabled(!on)
            .accessibilityLabel(L10n.tr(stops ? "Zastavit" : "Odeslat"))
            .accessibilityValue(usedUp ? L10n.tr(CoachAllowance.tomorrow(allowance?.resetsOn) ? "nedostupné do zítřka" : "nedostupné do pondělí") : "")
        }
        .padding(5)
        .coachGlass(in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    /// + next to the field: take a photo or pick one. One photo a message.
    private var photoMenu: some View {
        Menu {
            Button { cameraOpen = true } label: { Label(L10n.pick("Vyfotit", "Take a photo"), systemImage: "camera") }
            Button { galleryOpen = true } label: { Label(L10n.pick("Vybrat fotku", "Choose a photo"), systemImage: "photo") }
        } label: {
            Image(systemName: "plus").scaledFont(17, weight: .medium, cap: .denseCap).foregroundStyle(CoachLook.ink)
                .frame(width: 38, height: 38).background(CoachLook.soft, in: Circle())
                .frame(width: 44, height: 44).contentShape(Circle())
        }
        .disabled(photo != nil || sending || model.demo)
        .opacity(photo != nil ? 0.35 : 1)
        .accessibilityLabel(L10n.tr("Přidat fotku"))
    }

    /// The photo waiting above the text, with × to take it away.
    private func photoThumb(_ image: UIImage) -> some View {
        Image(uiImage: image).resizable().scaledToFill()
            .frame(width: 64, height: 64)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(alignment: .topTrailing) {
                Button { photo = nil } label: {
                    Image(systemName: "xmark").scaledFont(9, weight: .bold, cap: .denseCap).foregroundStyle(.white)
                        .frame(width: 20, height: 20).background(Color.black.opacity(0.65), in: Circle())
                        // The small × in a 44 pt target, centred where it was.
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .offset(x: 8, y: -8)
                .accessibilityLabel(L10n.tr("Odebrat fotku"))
            }
    }

    // MARK: Actions

    /// The second tap of a fast double tap on Send lands on Stop, which took its place: it stops nothing.
    private func stopTapped() {
        if let askedAt, Date().timeIntervalSince(askedAt) < 0.5 { return }
        answering?.cancel()
    }

    /// `replyTo`: the coach message whose question chip the text is (a free answer).
    /// `resend`: a question that got no answer goes out again with its own photo; the field stays as it is.
    private func send(replyTo: Int? = nil, resend: String? = nil, resendPhoto: UIImage? = nil) async {
        let task = Task { await deliver(replyTo: replyTo, resend: resend, resendPhoto: resendPhoto) }
        // A second tap while an answer is on its way does nothing: Stop keeps the first one.
        if !sending, answering == nil { answering = task }
        await task.value
        if answering == task { answering = nil }
    }

    private func deliver(replyTo: Int?, resend: String?, resendPhoto: UIImage?) async {
        let text = (resend ?? input).trimmingCharacters(in: .whitespacesAndNewlines)
        let picture = resend == nil ? photo : resendPhoto
        // A data question from the arrow, sent as it was put in: still answered from data.
        if let prompt = filled, replyTo == nil, resend == nil {
            filled = nil
            if prompt.intent != nil, picture == nil, text == prompt.text { await ask(prompt); return }
        }
        // The demo has no account to ask with: a ready answer from the sample day.
        if model.demo {
            guard !text.isEmpty, !sending else { return }
            await demoAnswer(text)
            return
        }
        // A chip of the server's question is a free answer, also with the week's messages used up.
        guard !text.isEmpty || picture != nil, !sending, !usedUp || replyTo != nil else { return }
        if resend == nil { input = ""; photo = nil }
        error = nil
        if resend == nil, replyTo == nil, picture == nil, messages.last?.weekDraft?.status == "draft" {
            sending = true
            let done = await weekWritten(text)
            sending = false
            if done { return }
        }
        dropCards()
        unfinished = nil
        // A message that failed before goes out again as this one (Try again), not twice.
        messages.removeAll { $0.mine && $0.failed != nil }
        // The question's chips go once the athlete answers, with a chip or in words.
        for i in messages.indices { messages[i].chips = []; messages[i].followUps = [] }
        // A stored answer has a higher id than any before it: how "Načíst odpověď" knows it came.
        let newestStored = messages.compactMap(\.serverId).max() ?? 0
        let mine = Bubble(mine: true, text: text, photo: picture)
        asked = mine.id
        messages.append(mine)
        let reply = Bubble(mine: false, text: "")
        messages.append(reply)
        // By id, not index: the list may change while the answer streams in.
        let id = reply.id
        sending = true
        progress = L10n.tr("Kouč přemýšlí…")
        let began = Date()
        askedAt = began
        defer { sending = false; progress = nil }
        // An answer that failed or was cut keeps no steps: they would spin on without an end.
        defer { edit(id) { if $0.answeredIn == nil { $0.steps = [] } } }
        // A switch to another app mid-answer: iOS gives about half a minute
        // more before the connection is frozen and lost.
        let background = FinishInBackground("Coach answer")
        defer { background.end() }
        // The chat the server saves the answer in (the "chat" event).
        var savedIn: Int?
        // As asked: the chat may be left, and no longer temporary, before the answer ends.
        let temporary = ghost
        // Made smaller first: the server takes one JPEG up to about 1.8 MB.
        var image: String?
        if let picture {
            guard let jpeg = await picture.jpegForUpload(side: 1600) else {
                messages.removeAll { $0.id == id || $0.id == mine.id }
                if resend == nil || input.isEmpty { input = text }
                error = L10n.tr("Fotku se nepodařilo připravit. Zkus jinou.")
                return
            }
            image = "data:image/jpeg;base64," + jpeg.base64EncodedString()
            // Stopped while the photo was made smaller: nothing is sent.
            if Task.isCancelled { stop(id, savedIn: nil); return }
        }
        // The answer streams in a few words at a time; the bubble shows it at
        // most ten times a second, so a long answer does not re-lay the chat
        // with every word. The last text always shows.
        var unshown: String?
        var shownAt = Date.distantPast
        do {
            for try await event in model.api.askCoach(text, chatId: chatId, view: view, date: date, image: image, appContext: current?.appContext, ghost: temporary, reply: replyTo) {
                switch event {
                case .progress(let p): progress = p
                case .chat(let chat):
                    savedIn = chat
                    // Leaving a temporary chat deletes it, so its id is needed at once.
                    if temporary, ghost { chatId = chat } else if temporary { try? await model.api.deleteChat(id: chat) }
                case .step(let step): edit(id) { $0.steps = CoachStep.merged($0.steps, step) }
                case .answer(let a):
                    if Date().timeIntervalSince(shownAt) >= 0.1 {
                        edit(id) { $0.text = a }
                        shownAt = Date()
                        unshown = nil
                    } else {
                        unshown = a
                    }
                case .done(let result):
                    let last = unshown
                    unshown = nil
                    edit(id) {
                        if let a = result.answer ?? last { $0.text = a }
                        $0.answeredIn = max(1, Int(Date().timeIntervalSince(began).rounded()))
                        $0.steps = CoachStep.shown(result.steps ?? $0.steps, check: result.check?.status)
                        $0.serverId = result.messageId
                        $0.at = Date()
                        $0.sources = result.sources
                        $0.cards = result.cards
                        $0.actions = result.actions ?? []
                        $0.visuals = result.visuals ?? []
                        $0.followUps = Array((result.followUps ?? []).filter { s in !s.isEmpty }.prefix(3))
                        $0.memory = (result.sportChanges?.chips ?? []) + (result.memoryChanges?.chips ?? []) + (result.memoryProposals?.proposals ?? [])
                        // A food sentence: the card says it all, the summary text is not shown.
                        if result.kind == "food_draft", let draft = result.draft, draft.items.contains(where: { $0.product != nil }) {
                            $0.food = draft
                            $0.text = ""
                        }
                    }
                    // Cards confirmed by a yes in the text: shown as done, the plan reloaded.
                    if let confirmed = result.confirmedInChat, !confirmed.isEmpty {
                        let ids = Set(confirmed.compactMap(\.draftId))
                        for i in messages.indices { for a in messages[i].actions where a.draftId.map(ids.contains) == true { messages[i].decided[a.draftId!] = L10n.tr("Hotovo."); messages[i].states[a.draftId!] = .confirmed } }
                        Task { await model.refreshTraining(); await model.refresh() }
                    }
                    // "Vrať to" took back a phone setting: it goes back here too, as after Vrátit (audit K10).
                    if let undone = result.undoneSettings, !undone.isEmpty {
                        let ids = Set(undone.compactMap(\.draftId))
                        for i in messages.indices { for a in messages[i].actions where a.draftId.map(ids.contains) == true { messages[i].undo[a.draftId!] = nil; messages[i].decided[a.draftId!] = L10n.tr("Vráceno") } }
                        Task { for a in undone { await restorePhoneSetting(a) } }
                    }
                    // "Vrať to" took back a workout the coach logged: its Apple Health copy goes too.
                    if let keys = result.removedWorkouts, !keys.isEmpty { Task { for key in keys { await AppleHealthExport.shared.removeWorkout(key: key) } } }
                    // A sport turned off: Training and Aktivita dne without it.
                    if result.sportChanges?.removed?.isEmpty == false { Task { await model.refreshTraining(); await model.reloadToday() } }
                    // A temporary chat is never opened again.
                    if let chat = result.chatId, !temporary || ghost {
                        chatId = chat
                        if aboutSubject && !temporary { keepChat(chat) }
                    }
                    if let a = result.coachAllowance {
                        // No line at 75 %: the counter above the field says it from 4 left (AI-4).
                        allowance = a
                        // The extra messages are gone too: the card now, not a refused message later.
                        if a.more == false { usedUp = true }
                    }
                }
            }
            if let last = unshown { edit(id) { $0.text = last } }
            // The stream ends without an error when Stop cancels it.
            if Task.isCancelled { stop(id, savedIn: temporary ? nil : savedIn); return }
            messages.removeAll { $0.id == id && $0.text.isEmpty && $0.food == nil }
        } catch APIError.aiConsentRequired {
            messages.removeAll { $0.id == id }
            // Without Pro the offer first, also from a server that asks for the consent before it.
            if hasPro == nil { await loadAllowance() }
            unsent = (mine.id, text, picture, replyTo)
            needsSubscription = hasPro == false
            needsConsent = !needsSubscription
        } catch APIError.subscriptionRequired {
            messages.removeAll { $0.id == id }
            unsent = (mine.id, text, picture, replyTo)
            needsSubscription = true
        } catch APIError.coachAllowanceUsed(_, let a) {
            // The question stays in the field for next week.
            messages.removeAll { $0.id == id || $0.id == mine.id }
            if resend == nil || input.isEmpty { input = text }
            photo = photo ?? picture
            if let a { allowance = a }
            usedUp = true
        } catch where Task.isCancelled {
            stop(id, savedIn: temporary ? nil : savedIn)
        } catch {
            let answered = !(messages.first { $0.id == id }?.text.isEmpty ?? true)
            if let savedIn, error is URLError || (error as? APIError) == .interrupted {
                // The server finishes the answer and saves it in the chat: load it, don't ask (and count) again.
                messages.removeAll { $0.id == id && $0.text.isEmpty }
                chatId = savedIn
                if aboutSubject && !temporary { keepChat(savedIn) }
                unfinished = (savedIn, newestStored)
                self.error = L10n.tr("Spojení se přerušilo. Kouč odpověď dopíše a uloží ji do chatu.")
            } else if !answered {
                // Nothing came: the question stays with why and Try again under it (D-KOUC-5).
                messages.removeAll { $0.id == id }
                failedPhoto = picture
                let offline = (error as? URLError).map { [.notConnectedToInternet, .networkConnectionLost, .dataNotAllowed].contains($0.code) } ?? false
                // The server's own sentence says why (busy, limit, try again; 617 #6), not only "Couldn't get an answer".
                let reason: String? = {
                    if case .message(let text)? = error as? APIError, !text.isEmpty { return text }
                    return nil
                }()
                edit(mine.id) { $0.failed = offline ? L10n.tr("Jsi offline. Zkus to znovu, až budeš připojený.")
                    : (error as? URLError)?.code == .timedOut ? L10n.tr("Odpověď trvala moc dlouho. Zkus to znovu.")
                    : reason ?? L10n.tr("Odpověď se nepodařilo získat.") }
            } else {
                // Cut off halfway: a plain sentence, not the system's error or a bare "502" (audit K2).
                self.error = L10n.tr("Odpověď se přerušila. Zkus to znovu.")
            }
        }
    }

    /// Stop: the words that came stay, with "Stopped" under them; the chat goes on where the server keeps it.
    /// `savedIn` nil: a temporary chat, whose id is set as soon as the server names it.
    private func stop(_ bubble: UUID, savedIn: Int?) {
        edit(bubble) { if $0.answeredIn == nil { $0.stopped = true } }
        // The server still finishes and counts the message.
        if !model.demo { Task { await loadAllowance() } }
        guard let savedIn else { return }
        chatId = savedIn
        if aboutSubject { keepChat(savedIn) }
    }

    /// A chip of the server's question: its text goes as the athlete's message, in this chat.
    private func answer(_ chip: String, to message: Int?) {
        guard let message, !sending else { return }
        input = chip
        Task { await send(replyTo: message) }
    }

    /// Try again under a message that got no answer: it goes out once more.
    private func retry(_ bubble: Bubble) {
        guard bubble.mine, bubble.failed != nil, !sending else { return }
        if let prompt = bubble.prompt {
            Task { await ask(prompt, again: true) }
            return
        }
        let picture = failedPhoto
        failedPhoto = nil
        // The failed text goes out as it was; a draft typed meanwhile stays in the field (audit K1).
        Task { await send(resend: bubble.text, resendPhoto: picture) }
    }

    /// Under the line about the lost connection: the answer from the chat once the server saved it.
    private var loadAnswerButton: some View {
        Button {
            Task { await loadAnswer() }
        } label: {
            HStack(spacing: 8) {
                Text("Načíst odpověď").font(Typo.bodyStrong)
                if loadingAnswer { ProgressView().controlSize(.small) }
            }
            .frame(minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(Palette.ink)
        .disabled(loadingAnswer)
    }

    private func loadAnswer() async {
        guard let wait = unfinished, !loadingAnswer else { return }
        loadingAnswer = true
        defer { loadingAnswer = false }
        do {
            let chat = try await model.api.chat(id: wait.chat)
            guard chat.messages.contains(where: { $0.role == "assistant" && ($0.serverId ?? 0) > wait.after }) else {
                error = L10n.tr("Kouč odpověď ještě píše. Zkus to za chvíli.")
                return
            }
            unfinished = nil
            error = nil
            show(chat)
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// The coach's answer at the end of the chat (the line about the week's
    /// messages may follow it); nil while the athlete's question waits for one.
    private var lastAnswer: Bubble? {
        guard let last = messages.last, !last.mine, !last.text.isEmpty else { return nil }
        return last
    }

    /// Thumbs need the stored answer; the demo's sample answers keep them on the phone.
    private func canRate(_ bubble: Bubble) -> Bool {
        !bubble.mine && !bubble.text.isEmpty && (bubble.serverId != nil || model.demo)
    }

    /// Up toggles; down fills at once and opens the panel with the reasons,
    /// which saves it (CoachView.pendingDown); a second tap on either takes it back.
    private func rateTapped(_ bubble: UUID, _ rating: String?) {
        if rating == "down", let b = messages.first(where: { $0.id == bubble }) {
            pendingDown = (bubble, b.rating)
            edit(bubble) { $0.rating = "down" }
            dislikedAnswer = b
            return
        }
        Task { await rate(bubble, rating) }
    }

    /// Only the answer's id, the thumb and the reason go to the server, never
    /// the text. `before`: the thumb to go back to when saving fails.
    private func rate(_ bubble: UUID, _ rating: String?, reason: String? = nil, before: String?? = nil) async {
        guard let b = messages.first(where: { $0.id == bubble }) else { return }
        let before = before ?? b.rating
        edit(bubble) { $0.rating = rating }
        guard !model.demo, let serverId = b.serverId else { return }
        do {
            try await model.api.rateAnswer(messageId: serverId, rating: rating, reason: reason)
        } catch {
            edit(bubble) { $0.rating = before }
            self.error = error.localizedDescription
        }
    }

    /// "Otevřít plán" under a started plan: the chat closes on the plan in Training.
    private func openPlan() {
        dismiss()
        model.open(.trainingPlan)
    }

    /// The demo's answer, written out a few words at a time as the server's would be.
    private func demoAnswer(_ text: String) async {
        input = ""
        let mine = Bubble(mine: true, text: text)
        asked = mine.id
        messages.append(mine)
        let reply = Bubble(mine: false, text: "")
        messages.append(reply)
        sending = true
        let began = Date()
        askedAt = began
        // The server's steps, as a real question shows them.
        progress = L10n.tr("Kouč čte tvoje data…")
        defer { sending = false; progress = nil }
        try? await Task.sleep(for: .seconds(0.7))
        progress = L10n.tr("Kouč píše…")
        try? await Task.sleep(for: .seconds(0.5))
        let words = DemoData.coachAnswer(text).split(separator: " ")
        for i in words.indices {
            try? await Task.sleep(for: .milliseconds(60))
            if Task.isCancelled { stop(reply.id, savedIn: nil); return }
            edit(reply.id) { $0.text = words[...i].joined(separator: " ") }
        }
        edit(reply.id) { $0.answeredIn = max(1, Int(Date().timeIntervalSince(began).rounded())) }
    }

    private func edit(_ id: UUID, _ change: (inout Bubble) -> Void) {
        guard let i = messages.firstIndex(where: { $0.id == id }) else { return }
        change(&messages[i])
    }

    private func decide(_ action: CoachAction, confirm: Bool, sports: [String]? = nil, in bubble: UUID) async {
        guard let draftId = action.draftId, !deciding.contains(draftId) else { return }
        deciding.insert(draftId)
        defer { deciding.remove(draftId) }
        do {
            edit(bubble) { $0.failedActions[draftId] = nil }
            // What goes from the day, for the line over the card once it is confirmed.
            let gym = action.type == "workout" && action.sport == "gym" && model.training != nil
            let before = gym ? CoachWorkoutFacts.gym(on: action.date ?? "", in: model.training).map { CoachWorkoutFacts.name($0.title, $0.minutes) } ?? "" : nil
            let answer = try await model.api.decideCoachAction(draftId: draftId, confirm: confirm, sports: sports)
            edit(bubble) {
                $0.states[draftId] = confirm ? .confirmed : .rejected
                if confirm { $0.replaced[draftId] = before }
                $0.decided[draftId] = answer.message ?? (confirm ? "Hotovo." : "Zamítnuto.")
                if let token = answer.undo { $0.undo[draftId] = token }
            }
            // A workout the coach logged goes to Apple Health and the toast, as after Zapsat trénink.
            if confirm, action.type == "activity_log", let logged = answer.logged, let key = logged.activityKey, let date = action.date {
                let activity = ActivityToSync(key: key, sport: action.sport ?? "other", name: action.activityName ?? L10n.tr("Trénink"), date: date,
                                              start: AppleHealthExport.serverDate(logged.start), minutes: Int(action.minutes ?? 0), notes: "", rpe: nil, type: action.sport == nil || action.sport == "other" ? logged.type : nil)
                await model.shareActivity(activity, sends: logged.sends ?? [])
            }
            if confirm, action.changesSleep { await syncSleep() }
            if confirm, action.changesNotification || action.type == "app_setting" { rememberSetting(action) }
            if confirm, action.changesNotification, let kind = action.notifyKind { await setNotification(kind, on: false) }
            if confirm, action.type == "app_setting" { await applySetting(action, undo: false) }
            if confirm { weekFollows(action); await model.refreshTraining(); await model.refresh(); if action.changesFood { await model.refreshFood() } }
            // The pill and the period on Health and in the calendar follow the card.
            if confirm, action.changesCycle { await model.loadCycle() }
        } catch {
            edit(bubble) { $0.failedActions[draftId] = error.localizedDescription }
        }
    }

    /// Kratší, Delší, Lehčí, Těžší, Jiný den or Vrátit on a workout card: the
    /// server changes it by rules, no AI and no message counted.
    private func adjust(_ action: CoachAction, chip: String, date: String?, in bubble: UUID) async {
        guard let draftId = action.draftId, messages.first(where: { $0.id == bubble })?.adjusting[draftId] == nil else { return }
        edit(bubble) { $0.failedActions[draftId] = nil; $0.adjusting[draftId] = chip }
        do {
            let answer = try await model.api.adjustCoachAction(draftId: draftId, chip: chip, date: date)
            edit(bubble) { b in
                b.adjusting[draftId] = nil
                if let i = b.actions.firstIndex(where: { $0.draftId == draftId }) { b.actions[i] = answer.action }
                if let saved = answer.memory?.saved { b.memory.append(CoachMemoryChip(kind: .saved, text: saved, showsText: true)) }
            }
        } catch {
            edit(bubble) { $0.adjusting[draftId] = nil; $0.failedActions[draftId] = error.localizedDescription }
        }
    }

    /// "Vrátit" under a confirmed change of a done activity.
    private func undo(_ action: CoachAction, in bubble: UUID) async {
        guard let draftId = action.draftId, let token = messages.first(where: { $0.id == bubble })?.undo[draftId] else { return }
        deciding.insert(draftId)
        defer { deciding.remove(draftId) }
        // The button goes at the first tap, so a second tap can't take back an older change (audit K15).
        edit(bubble) { $0.undo[draftId] = nil }
        do {
            let undone = try await model.api.undoActivityChange(token: token)
            if let key = undone.activityKey { await AppleHealthExport.shared.removeWorkout(key: key) }
            edit(bubble) {
                // A workout is a proposal again; an older server only takes it back.
                $0.decided[draftId] = undone.reopened ? nil : L10n.tr("Vráceno")
                $0.states[draftId] = undone.reopened ? nil : .undone
            }
            if action.changesSleep { await syncSleep() }
            await restorePhoneSetting(action)
            weekFollows(action)
            await model.refreshTraining(); await model.refresh()
            if action.changesFood { await model.refreshFood() }
            if action.changesCycle { await model.loadCycle() }
        } catch {
            edit(bubble) { $0.undo[draftId] = token }
            self.error = error.localizedDescription
        }
    }

    /// Food of a day gone by changes what is left for today: the week is asked for again.
    private func weekFollows(_ action: CoachAction) {
        if action.type.hasPrefix("food_"), action.date.map({ $0 < AppModel.localDate(Date()) }) ?? true { model.weekBehind = true }
    }

    /// "Show proposal" after Not now: the card with Confirm is back.
    private func reopen(_ action: CoachAction, in bubble: UUID) async {
        guard let draftId = action.draftId, !deciding.contains(draftId) else { return }
        deciding.insert(draftId)
        defer { deciding.remove(draftId) }
        edit(bubble) { $0.failedActions[draftId] = nil }
        do {
            try await model.api.reopenCoachAction(draftId: draftId)
            edit(bubble) { $0.states[draftId] = nil; $0.decided[draftId] = nil }
        } catch {
            edit(bubble) { $0.failedActions[draftId] = error.localizedDescription }
        }
    }

    /// A phone setting (units, language, a notification) a card changed goes back
    /// on this phone: the value from before, else the opposite switch.
    private func restorePhoneSetting(_ action: CoachAction) async {
        if restoreSetting(action) {
            if action.notifyKind == "morning" || action.notifyKind == "water" { await PushRegistration.refresh(api: model.api) }
            if action.notifyKind != nil, let today = model.today { await Reminders.reschedule(from: today) }
            if action.setting?.hasPrefix("units_") == true { WidgetBridge.reload() }
            if action.setting?.hasPrefix("language_") == true { WidgetBridge.reload(); await model.refreshAll() }
        } else {
            if action.changesNotification, let kind = action.notifyKind { await setNotification(kind, on: true) }
            if action.type == "app_setting" { await applySetting(action, undo: true) }
        }
    }

    /// The phone setting a card changes, with the key it is kept under.
    private func settingKey(_ action: CoachAction) -> String? {
        if action.changesNotification || action.setting == "notify_on" {
            return action.notifyKind.map { $0 == "morning" ? PushRegistration.morningKey : "remind." + $0 }
        }
        if action.setting?.hasPrefix("units_") == true { return Units.key }
        if action.setting?.hasPrefix("language_") == true { return L10n.key }
        return nil
    }

    private static func beforeKey(_ draftId: Int) -> String { "coach.settingBefore.\(draftId)" }

    /// Before the coach changes a setting: what it was, by the card, so Vrátit
    /// puts that back instead of switching to the other value (imperial set on
    /// a phone already imperial came back as metric, Astra review 2026-12-12).
    private func rememberSetting(_ action: CoachAction) {
        guard let draftId = action.draftId, let key = settingKey(action) else { return }
        let now: Any? = key == Units.key ? (Units.imperial ? "imperial" : "metric")
            : key == L10n.key ? L10n.language
            : UserDefaults.standard.object(forKey: key)
        // A notification never switched keeps its default: "" restores that.
        UserDefaults.standard.set(now ?? "", forKey: Self.beforeKey(draftId))
    }

    /// Vrátit with the value from before: true when it was put back.
    private func restoreSetting(_ action: CoachAction) -> Bool {
        guard let draftId = action.draftId, let key = settingKey(action),
              let before = UserDefaults.standard.object(forKey: Self.beforeKey(draftId)) else { return false }
        UserDefaults.standard.removeObject(forKey: Self.beforeKey(draftId))
        switch before {
        case let value as String where key == Units.key: Units.setSystem(value)
        case let value as String where key == L10n.key: L10n.setLanguage(value)
        case let value as Bool: UserDefaults.standard.set(value, forKey: key)
        default: UserDefaults.standard.removeObject(forKey: key)
        }
        return true
    }

    /// Vypnout oznámení and its Vrátit: the same switch as Nastavení → Oznámení
    /// (Reminders' keys), then the reminders and the server's pushes follow it.
    private func setNotification(_ kind: String, on: Bool) async {
        UserDefaults.standard.set(on, forKey: kind == "morning" ? PushRegistration.morningKey : "remind." + kind)
        if kind == "morning" || kind == "water" { await PushRegistration.refresh(api: model.api) }
        if let today = model.today { await Reminders.reschedule(from: today) }
    }

    /// Units, language or one notification on from the coach, and its Vrátit:
    /// the same switches as Nastavení → Jednotky, Jazyk and Oznámení. A
    /// notification turned on asks iOS for the permission once; when iOS has
    /// it turned off, the iPhone's Settings open.
    private func applySetting(_ action: CoachAction, undo: Bool) async {
        switch action.setting {
        case "units_imperial", "units_metric":
            Units.setSystem((action.setting == "units_imperial") != undo ? "imperial" : "metric")
            WidgetBridge.reload()
        case "language_en", "language_cs":
            L10n.setLanguage((action.setting == "language_en") != undo ? "en" : "cs")
            WidgetBridge.reload()
            await model.refreshAll()
        case "notify_on":
            guard let kind = action.notifyKind else { return }
            if !undo {
                // Switched on only with iOS's permission, else it would look on and never ring (audit K8).
                let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
                if status == .notDetermined, await Reminders.requestPermission() == false { return }
                if status == .denied {
                    if let url = URL(string: UIApplication.openSettingsURLString) { _ = await UIApplication.shared.open(url) }
                    return
                }
            }
            await setNotification(kind, on: !undo)
        default: break
        }
    }

    /// Zítra vstávání and its Vrátit: the iPhone's alarm rings at the saved
    /// wake time, as after Spánek → only tonight, and Spánek shows the new bedtime.
    private func syncSleep() async {
        if UserDefaults.standard.bool(forKey: "systemAlarm"), let profile = try? await model.api.profile() {
            _ = await SystemAlarm.sync(profile: profile)
        }
        await model.refreshHealth()
    }

    /// "Zpět" under an answer: what the coach remembered, forgot or rewrote goes back.
    private func undo(_ chip: CoachMemoryChip, in bubble: UUID) async {
        do {
            switch chip.kind {
            case .saved: try await model.api.forgetMemory(chip.text)
            case .forgotten: try await model.api.addMemory(chip.text)
            case .updated: try await model.api.editMemory(from: chip.text, to: chip.from ?? chip.text)
            // The sport is suggested again (Sporty k navrhování).
            case .sportOff: try await model.api.setSportSuggested(chip.text, true); await model.refreshTraining(); await model.reloadToday()
            }
            edit(bubble) { b in
                if let i = b.memory.firstIndex(where: { $0.id == chip.id }) { b.memory[i].undone = true }
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// "Zapomenout" or "Přepsat" under an answer changes the memory as the coach
    /// proposed and leaves the usual line with "Zpět"; "Nechat" keeps it as it is.
    private func decide(_ chip: CoachMemoryChip, _ yes: Bool, in bubble: UUID) async {
        do {
            if yes {
                switch chip.kind {
                // A pain the athlete says has passed stays under Past.
                case .forgotten: try await model.api.forgetMemory(chip.text, toPast: true)
                case .updated: try await model.api.editMemory(from: chip.from ?? chip.text, to: chip.text)
                case .saved: try await model.api.addMemory(chip.text)
                case .sportOff: break
                }
            }
            edit(bubble) { b in
                if let i = b.memory.firstIndex(where: { $0.id == chip.id }) { b.memory[i].proposed = false; b.memory[i].kept = !yes }
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Logs the confirmed foods (nil items: "Ne"), then says what is left of the day.
    private func logFood(_ items: [(product: FoodProduct, amount: Double, meal: String)]?, meal: String, in bubble: UUID) async {
        guard let draft = messages.first(where: { $0.id == bubble })?.food else { return }
        guard let items else { edit(bubble) { $0.logged = L10n.tr("Nezapsáno.") }; return }
        var failed: String?
        for item in items {
            if let message = await model.logFood(product: item.product, amount: item.amount, meal: item.meal, day: draft.date, refreshAfter: false) { failed = message }
        }
        // Shown at once; they go out in the background, Food and Today load after.
        Task { await model.sendOutbox(reloadToday: true) }
        if model.food == nil { await model.refreshFood() }
        if let failed { edit(bubble) { $0.logged = failed }; return }
        edit(bubble) { $0.logged = L10n.tr(Self.loggedTo[meal] ?? "Zapsáno"); $0.loggedOK = true }
        // A new sentence at the end, not the question before it.
        asked = nil
        if let left = Self.leftText(model.food, date: draft.date) { messages.append(Bubble(mine: false, text: left)) }
    }

    static let loggedTo = ["breakfast": "Zapsáno do snídaně", "snack_am": "Zapsáno do dopolední svačiny", "lunch": "Zapsáno do oběda",
                           "snack_pm": "Zapsáno do odpolední svačiny", "dinner": "Zapsáno do večeře", "snack_late": "Zapsáno do druhé večeře"]

    /// "Zbývá ti 1 340 kcal a 88 g bílkovin." from the day's food, when it is that day.
    static func leftText(_ food: FoodSnapshot?, date: String) -> String? {
        guard let food, food.date == date, let target = food.target else { return nil }
        let kcal = Int((target - (food.kcal ?? 0)).rounded())
        if kcal <= 0 { return L10n.tr("Cíl na dnešek je splněný.") }
        let protein = food.macros.protein.target.map { Int(($0 - (food.macros.protein.eaten ?? 0)).rounded()) } ?? 0
        return protein > 0 ? L10n.f("Zbývá ti %d kcal a %d g bílkovin.", kcal, protein) : L10n.f("Zbývá ti %d kcal.", kcal)
    }

    /// What the open conversation is about: nil for one opened from the panel.
    private var current: CoachSubject? { aboutSubject ? subject : nil }

    /// A topic's question: one with an intent is answered from data (no AI,
    /// not counted), the others go to the coach as typed.
    /// `again`: Try again under one that failed; a draft typed meanwhile stays.
    private func ask(_ prompt: CoachTopicPrompt, again: Bool = false) async {
        // A second tap before the topics hide: the first question is on its way, the draft in the field stays.
        guard !sending else { return }
        guard let intent = prompt.intent, !model.demo else {
            input = prompt.text
            await send()
            return
        }
        // Used up: a message the limit refused waits in the field (audit K14).
        if !again, !usedUp { input = "" }
        error = nil
        dropCards()
        // Data has nothing to stop: a cancelled read would go to the coach instead.
        answering = nil
        // Only a data question that failed: a message to the coach keeps its Try again.
        messages.removeAll { $0.mine && $0.failed != nil && $0.prompt != nil }
        let mine = Bubble(mine: true, text: prompt.text)
        asked = mine.id
        messages.append(mine)
        sending = true
        // Used up: the answer gets the room, the topics come back under it.
        if usedUp { topic = nil }
        let temporary = ghost
        let result = try? await model.api.dataAnswer(intent: intent, range: prompt.range, chatId: chatId, ghost: temporary)
        sending = false
        // The temporary chat was left meanwhile: what the server opened for it goes.
        if temporary, !ghost {
            if let id = result?.chatId { try? await model.api.deleteChat(id: id) }
            return
        }
        // The data did not load: said under the question with Try again, no AI instead.
        // Used up, or tried again: no answer at all says so too, never a message to the coach (AI) instead.
        if let failure = result?.failure ?? ((usedUp || again) && result?.card == nil ? L10n.tr("Odpověď z dat se teď nepodařilo načíst.") : nil) {
            edit(mine.id) { $0.failed = failure; $0.prompt = prompt }
            return
        }
        guard let result, let card = result.card else {
            // An older server or Chat v1 off: the coach answers it as before.
            messages.removeAll { $0.id == mine.id }
            input = prompt.text
            await send()
            return
        }
        if let question = result.question { edit(mine.id) { $0.text = question } }
        var reply = Bubble(mine: false, text: "")
        reply.data = card
        reply.serverId = result.messageId
        if let id = result.messageId { Self.dataAnswers.insert(id) }
        reply.at = Date()
        messages.append(reply)
        if let chat = result.chatId {
            chatId = chat
            if aboutSubject && !ghost { keepChat(chat) }
        }
    }

    private func newChat() {
        leaveGhost()
        messages = []
        chatId = nil
        chatTitle = nil
        asked = nil
        error = nil
        dropCards()
        unfinished = nil
        aboutSubject = true
        topic = nil
        filled = nil
        // A new conversation gets no extra messages.
        runningChat = false
        usedUp = allowance?.usedUp == true
    }

    /// The server keeps a one-line "[Návrhy: …]" with each answer, so later
    /// turns know what was proposed; a reopened chat shows the answer only.
    static func withoutProposalNote(_ text: String) -> String {
        text.replacingOccurrences(of: #"\s*\[(?:Návrhy|Proposals): [^\]]*\]\s*$"#, with: "", options: .regularExpression)
    }

    /// The server keeps "[Fotka] " where a photo was sent; the photo itself is not kept.
    static func withoutPhotoMark(_ text: String) -> (text: String, marked: Bool) {
        for mark in ["[Fotka] ", "[Photo] "] where text.hasPrefix(mark) { return (String(text.dropFirst(mark.count)), true) }
        return (text, false)
    }

    private func open(_ id: Int, at message: Int? = nil) async {
        dropCards()
        // The phone's copy (last 14 days) first, so a chat opens at once and offline too.
        var shownCached = false
        if message == nil, let cached = CoachChatCache.loadChat(id: id) {
            found = nil
            show(cached)
            shownCached = true
        }
        do {
            unfinished = nil
            let chat = try await model.api.chat(id: id)
            // The bubbles follow the chat's messages one to one (show), so the found one is at its index.
            let index = message.flatMap { m in chat.messages.firstIndex { $0.serverId == m } }
            found = nil
            show(chat)
            guard let index, messages.indices.contains(index) else { return }
            let bubble = messages[index].id
            found = bubble
            try? await Task.sleep(for: .seconds(2.5))
            if found == bubble { withMotion(.easeOut(duration: 0.4)) { found = nil } }
        } catch {
            if !shownCached { self.error = error.localizedDescription }
        }
    }

    /// The answers from data given since the app started, by the server's id.
    private static var dataAnswers: Set<Int> = []

    /// When the coach was last written to in a chat: a question answered from data
    /// (and its answer) is no message to the coach, the server does not count it either.
    static func lastCoachTurn(_ messages: [ChatMessage], dataAnswers: Set<Int>) -> Date? {
        messages.indices.filter { i in
            let answer = messages[i].role == "user" ? i + 1 : i
            guard messages.indices.contains(answer), let id = messages[answer].serverId else { return true }
            return !dataAnswers.contains(id)
        }
        .compactMap { ChatsPanel.date(messages[$0].createdAt) }.max()
    }

    private func show(_ chat: ChatDetail) {
        chatId = chat.id
        chatTitle = chat.title.map { Self.withoutPhotoMark($0).text }
        asked = nil
        if aboutSubject { keepChat(chat.id) }
        // A conversation written in the last 30 minutes may still go on with the week used up
        // (src/coach-allowance.js checkCoachMessage): the field stays open and the server
        // decides; a refused message stays in the field (audit K14).
        runningChat = Self.lastCoachTurn(chat.messages, dataAnswers: Self.dataAnswers).map { Date().timeIntervalSince($0) < 30 * 60 } ?? false
        usedUp = allowance?.usedUp == true && !runningChat
        // The proposals stay under the answer they came with, decided or still open.
        let actions = chat.actions ?? []
        let read = messages.first { $0.id == reader.reading }?.serverId
        messages = chat.messages.map { m in
            guard m.role == "user" else {
                var bubble = Bubble(mine: false, text: Self.withoutProposalNote(m.content), serverId: m.serverId,
                                    at: ChatsPanel.date(m.createdAt), rating: m.rating)
                if let id = m.serverId {
                    if id == chat.question?.messageId { bubble.chips = chat.question?.chips ?? [] }
                    bubble.actions = actions.filter { $0.messageId == id }
                    for a in bubble.actions {
                        guard let draft = a.draftId, let state = a.draftStatus, state != "draft" else { continue }
                        bubble.decided[draft] = state == "confirmed" ? L10n.tr("Potvrzeno.") : state == "rejected" ? L10n.tr("Zamítnuto.") : L10n.tr("Návrh už neplatí.")
                        bubble.states[draft] = CoachProposalLine.State(rawValue: state) ?? .expired
                        if state == "confirmed", let token = a.undo { bubble.undo[draft] = token }
                    }
                }
                return bubble
            }
            let photo = Self.withoutPhotoMark(m.content)
            return Bubble(mine: true, text: photo.text, photoMark: photo.marked)
        }
        // The phone's copy replaced by the server's: the same answer goes on being read.
        if let read, let same = messages.first(where: { $0.serverId == read }) { reader.moved(to: same.id) }
        if let draft = chat.weekDraft, let i = messages.lastIndex(where: { !$0.mine }) { messages[i].weekDraft = draft }
        // A proposal not saved yet: the server reads the athlete's state again before a later save.
        if chat.weekDraft?.status == "draft", !stateAsked, !model.demo {
            stateAsked = true
            let api = model.api
            Task { _ = try? await api.weekProposal(chat: true) }
        }
        if let card = chat.card { Task { await loadCard(card) } }
    }

    /// The card of the coach's own message from the rules, loaded under it.
    private func loadCard(_ card: ChatDetail.Card) async {
        guard !model.demo else { return }
        switch card.kind {
        case "week_summary":
            guard let summary = try? await model.api.weekSummary(start: card.key) else { return }
            editMessage(card.messageId) { $0.week = summary }
        case "race_week":
            // Only while it is still this race's week.
            guard let race = try? await model.api.raceWeek(), race.race.date == card.key else { return }
            editMessage(card.messageId) { $0.raceWeek = race }
        default:
            break
        }
    }

    /// A chip under the race-week message: the chip as the athlete's bubble and
    /// its card under it, on the phone only (no AI, no message counted).
    private func showRace(_ chip: String, from bubble: UUID) {
        guard let i = messages.firstIndex(where: { $0.id == bubble }), let race = messages[i].raceWeek,
              let n = race.chips?.firstIndex(of: chip) else { return }
        messages[i].raceTapped.insert(n)
        messages.append(Bubble(mine: true, text: chip))
        messages.append(Bubble(mine: false, text: "", raceWeek: race, raceCard: n))
    }

    /// The Sunday message's buttons for this bubble (A2 mockup v2): the step under
    /// the week only until a proposal exists, the proposal's taps only on the latest one.
    private func weekHooks(_ bubble: Bubble) -> BubbleView.WeekHooks {
        // An undone proposal no longer counts: the step under the week comes back.
        let latest = messages.last(where: { $0.weekDraft.map { $0.status != "undone" } ?? false })?.id
        let index = messages.firstIndex(where: { $0.id == bubble.id }) ?? 0
        let listAbove = messages[..<index].contains { $0.weekDraft != nil }
        // The coach's own proposal leaves the question about a missed day until the athlete answers something.
        return BubbleView.WeekHooks(started: latest != nil && messages.contains(where: \.mine), live: bubble.id == latest, listAbove: listAbove, busy: weekBusy || sending,
                                    step: { action, suggestion in Task { await weekStep(action, suggestion) } },
                                    adjust: { chip in Task { await weekAdjust(chip.label) { try await $0.weekDraftAdjust(draftId: $1, chip: chip.id) } } },
                                    cannot: { days in Task { await weekAdjust(Self.cannotText(days)) { try await $0.weekDraftAdjust(draftId: $1, cantDays: days) } } },
                                    save: { Task { await weekSave() } },
                                    undo: { Task { await weekUndo() } },
                                    planNext: latest == nil ? ({ Task { await weekStep(nil, nil) } } as () -> Void) : nil,
                                    openTraining: { dismiss(); model.tab = .training; model.paths[.training] = [] })
    }

    @State private var stateAsked = false
    private var latestDraft: WeekDraft? { messages.last(where: { $0.weekDraft.map { $0.status != "undone" } ?? false })?.weekDraft }

    /// A failed week step, in the coach's words (not the system's error text).
    private var weekFailed: String { L10n.tr("Teď se to nepovedlo. Zkus to prosím znovu.") }

    /// "Move it", "Keep Thursday" or "Show next week" under the Sunday message:
    /// the proposal for next week, a missed day moved in it only. Free, no AI.
    private func weekStep(_ action: WeekSummary.StoodOut.Suggestion.Action?, _ suggestion: WeekSummary.StoodOut.Suggestion?) async {
        guard let chatId, !weekBusy, !model.demo else { return }
        let label = action?.label ?? L10n.tr("Ukázat příští týden")
        weekBusy = true
        defer { weekBusy = false }
        messages.append(Bubble(mine: true, text: label))
        do {
            let r = try await model.api.weekDraftStart(chatId: chatId, decision: action?.id ?? "next_week", label: label,
                                                       from: action?.id == "swap" ? suggestion?.fromWeekday : nil,
                                                       to: action?.id == "swap" ? suggestion?.toWeekday : nil)
            messages.append(Bubble(mine: false, text: r.reply ?? "", weekDraft: r.week))
            WeekProposalState.changed()
        } catch {
            messages.append(Bubble(mine: false, text: weekFailed))
        }
    }

    /// "I can't on Tuesday and Thursday" written right under a proposal changes it by the
    /// rules, free. False: anything else, the coach answers it.
    private func weekWritten(_ text: String) async -> Bool {
        guard let draft = messages.last?.weekDraft, draft.status == "draft", !weekBusy, text.count <= 200 else { return false }
        weekBusy = true
        defer { weekBusy = false }
        guard let r = try? await model.api.weekDraftCannot(draftId: draft.draftId, text: text), r.understood != false, let next = r.week else { return false }
        messages.append(Bubble(mine: true, text: text))
        messages.append(Bubble(mine: false, text: r.reply ?? "", weekDraft: next))
        WeekProposalState.changed()
        return true
    }

    /// "I can't on Tuesday and Thursday", the athlete's bubble for the days picked.
    static func cannotText(_ days: [Int]) -> String {
        guard !days.isEmpty else { return L10n.tr("Můžu každý den") }
        // Czech needs the day in its case, the other languages its name.
        let czech = ["v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu", "v neděli"]
        let names = days.compactMap { !L10n.isEnglish ? czech[safe: $0] : Fmt.weekdayTitle(ISODay.shift("2026-12-28", $0)) }
        let list = names.count > 1 ? L10n.f("%@ a %@", names.dropLast().joined(separator: ", "), names[names.count - 1]) : names.first ?? ""
        return L10n.f("Nemůžu %@", list)
    }

    private func weekAdjust(_ label: String, _ change: (APIClient, Int) async throws -> WeekDraftReply) async {
        guard let draft = latestDraft, !weekBusy else { return }
        weekBusy = true
        defer { weekBusy = false }
        messages.append(Bubble(mine: true, text: label))
        do {
            let r = try await change(model.api, draft.draftId)
            messages.append(Bubble(mine: false, text: r.reply ?? "", weekDraft: r.week))
            WeekProposalState.changed()
        } catch {
            messages.append(Bubble(mine: false, text: weekFailed))
        }
    }

    /// "Save to Training": the proposal goes to Training (and on to Intervals as any plan).
    private func weekSave() async {
        guard let draft = latestDraft, !weekBusy else { return }
        let label = L10n.tr("Uložit do Tréninku")
        weekBusy = true
        defer { weekBusy = false }
        messages.append(Bubble(mine: true, text: label))
        do {
            let r = try await model.api.weekDraftConfirm(draftId: draft.draftId, label: label)
            let writing = r.week?.status == "confirming" ? L10n.pick("Týden se ještě ukládá do Tréninku.", "The week is still being saved to Training.") : ""
            messages.append(Bubble(mine: false, text: r.reply ?? writing, weekDraft: r.week))
            WeekProposalState.changed()
            await model.refreshTraining()
        } catch {
            messages.append(Bubble(mine: false, text: weekFailed))
        }
    }

    /// Undo after saving: the plan from before comes back.
    private func weekUndo() async {
        guard let draft = latestDraft, draft.saved, !weekBusy else { return }
        weekBusy = true
        defer { weekBusy = false }
        do {
            let r = try await model.api.weekDraftUndo(draftId: draft.draftId)
            messages.append(Bubble(mine: false, text: L10n.tr("Vráceno. Plán je jako předtím."), weekDraft: r.week))
            WeekProposalState.changed()
            await model.refreshTraining()
        } catch {
            messages.append(Bubble(mine: false, text: weekFailed))
        }
    }

    /// A coach message by its id on the server.
    private func editMessage(_ serverId: Int, _ change: (inout Bubble) -> Void) {
        guard let i = messages.firstIndex(where: { !$0.mine && $0.serverId == serverId }) else { return }
        change(&messages[i])
    }
}

struct BubbleView: View {
    /// The next workout of the answer, as Training has it (the same /app/api/training).
    static func nextSession(_ card: DataAnswer.Card, _ training: TrainingSnapshot?) -> TrainingSnapshot.Session? {
        guard card.intent == "next_workout", card.empty != true, let training else { return nil }
        return training.todaySessions?.first ?? training.next
    }

    let bubble: CoachView.Bubble
    /// The last answer: thumbs, copy and its time under it. Older answers have them on a long press.
    var last = false
    /// The answer is still coming: not read aloud before it is whole.
    var writing = false
    /// "up", "down" or nil (taken back); nil when the answer can't be rated.
    var rate: ((String?) -> Void)? = nil
    var decide: (CoachAction, Bool) -> Void
    /// Confirm on "Plan around your knee?" with the sports that rest.
    var confirmSports: (CoachAction, [String]) -> Void = { _, _ in }
    /// Try again under a message that got no answer.
    var retry: () -> Void = {}
    var undoMemory: (CoachMemoryChip) -> Void = { _ in }
    var decideMemory: (CoachMemoryChip, Bool) -> Void = { _, _ in }
    var undoAction: (CoachAction) -> Void = { _ in }
    /// Show proposal after Not now.
    var reopen: (CoachAction) -> Void = { _ in }
    /// Workout proposals with a newer one below, and those whose tap is on its way.
    var superseded: Set<Int> = []
    var deciding: Set<Int> = []
    /// Start workout on a card for today.
    var start: ((String) -> Void)? = nil
    var adjust: (CoachAction, String, String?) -> Void = { _, _, _ in }
    var logFood: ([(product: FoodProduct, amount: Double, meal: String)]?, String) -> Void = { _, _ in }
    var openPlan: () -> Void = {}
    /// The message a chat search opened: ringed for a moment.
    var found = false
    /// A tap on a chip of the server's question; nil while an answer is on its way.
    var answer: ((String) -> Void)? = nil
    /// A tap on a chip under the race-week message.
    var raceChip: (String) -> Void = { _ in }
    /// The Sunday message's next step and next week's proposal.
    var week = WeekHooks()

    struct WeekHooks {
        /// A proposal for next week exists in the chat: the step under the week is gone.
        var started = false
        /// This bubble holds the chat's latest proposal: only that one takes taps.
        var live = false
        /// An earlier bubble already shows this proposal's week (so a saved one need not repeat it).
        var listAbove = false
        var busy = false
        var step: (WeekSummary.StoodOut.Suggestion.Action, WeekSummary.StoodOut.Suggestion) -> Void = { _, _ in }
        var adjust: (WeekDraft.Chip) -> Void = { _ in }
        var cannot: ([Int]) -> Void = { _ in }
        var save: () -> Void = {}
        var undo: () -> Void = {}
        /// "Plan next week with the coach" on Your week; nil once a proposal exists.
        var planNext: (() -> Void)? = nil
        var openTraining: () -> Void = {}
    }
    /// Without Pro the "why" under a data answer has Pro's gold dot.
    var proDot = false
    /// "Open Sleep" under a data answer: the screen it comes from.
    var openRoute: (AppRoute) -> Void = { _ in }
    /// Training's data: "What is my next workout?" shows Training's own card of it.
    var training: TrainingSnapshot? = nil
    /// The phone's day, for "Yesterday" on a done workout's card.
    var today: String? = nil
    /// The "why" under a data answer goes to the coach; nil while an answer is on its way.
    var askWhy: ((String) -> Void)? = nil
    /// A suggested follow-up under the last answer goes to the coach; nil while an answer is on its way.
    var askFollowUp: ((String) -> Void)? = nil
    /// Nastavení kouče → Navazující otázky.
    @AppStorage("coach.followUpsOn") private var followUpsOn = true
    /// The messages are long text: they follow the iPhone's text size past the
    /// screens' cap, the cards around them stay capped (audit 20.b1).
    @Environment(\.fullTypeSize) private var fullTypeSize
    @Environment(\.dynamicTypeSize) private var typeSize

    /// Reads answers aloud in the open chat; nil elsewhere.
    @Environment(CoachReader.self) private var reader: CoachReader?

    private var reading: Bool { reader?.reading == bubble.id }
    private var read: (() -> Void)? {
        guard let reader, !writing else { return nil }
        return { reader.toggle(bubble.id, text: bubble.text) }
    }

    private var messageTypeSize: DynamicTypeSize { max(fullTypeSize ?? typeSize, typeSize) }

    @ViewBuilder private var foundRing: some View {
        if found {
            RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.amberBar, lineWidth: 2.5)
                .padding(-5)
                .transition(.opacity)
                .allowsHitTesting(false)
        }
    }

    var body: some View {
        VStack(alignment: bubble.mine ? .trailing : .leading, spacing: 10) {
            if let photo = bubble.photo {
                Image(uiImage: photo).resizable().scaledToFill()
                    .frame(width: 210, height: 210)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .accessibilityLabel(L10n.tr("Fotka"))
            } else if bubble.photoMark {
                Label(L10n.tr("Fotka"), systemImage: "photo")
                    .font(Typo.caption).foregroundStyle(Palette.muted)
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .background(Palette.ink.opacity(0.05), in: Capsule())
            }
            if !bubble.text.isEmpty {
                if bubble.mine {
                    CoachUserBubble {
                        Text(bubble.text).font(Typo.body)
                            .dynamicTypeSize(messageTypeSize)
                            .textSelection(.enabled)
                    }
                    .overlay { foundRing }
                    .frame(maxWidth: 290, alignment: .trailing)
                } else {
                    CoachWords(text: bubble.text)
                        .dynamicTypeSize(messageTypeSize)
                        .overlay { foundRing }
                        .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .contextMenu { AnswerActions.menu(text: bubble.text, rating: bubble.rating, rate: rate, read: read, reading: reading) }
                }
            }
            if bubble.stopped {
                Text(verbatim: L10n.pick("Zastaveno", "Stopped")).font(Typo.body).foregroundStyle(CoachLook.muted)
            }
            if let data = bubble.data {
                if last, let next = Self.nextSession(data, training), let training {
                    // Training's workout card (Petr 2026-12-07 and 12-23). Only on the last answer:
                    // an older one keeps the card it was answered with, not today's workout.
                    CoachNextWorkout(session: next, training: training, start: start)
                } else {
                    CoachDataCard(card: data, open: openRoute)
                }
                if let why = data.why, let askWhy {
                    CoachWhyChip(text: why, proDot: proDot) { askWhy(why) }
                }
            }
            if let done = bubble.cards?.workoutDone {
                CoachDoneWorkout(session: done, today: today ?? done.date)
            }
            if let year = bubble.cards?.sleepYear {
                CoachSleepYearCard(card: year, open: openRoute)
            }
            if !bubble.mine, let sources = bubble.sources {
                CoachSourceLines(sources: sources)
            }
            if !bubble.mine, !bubble.chips.isEmpty, let answer {
                CoachChips(chips: bubble.chips, tap: answer)
            }
            if let failed = bubble.failed {
                CoachFailedLine(text: failed, retry: retry)
            }
            ForEach(bubble.visuals, id: \.self) { kind in
                CoachVisual(kind: kind)
            }
            ForEach(bubble.memory) { chip in
                if chip.proposed {
                    MemoryProposalCard(chip: chip) { decideMemory(chip, $0) }
                } else {
                    MemoryChipView(chip: chip) { undoMemory(chip) }
                }
            }
            ForEach(bubble.actions) { action in
                let older: Bool = action.draftId.map { superseded.contains($0) } ?? false
                let waits: Bool = action.draftId.map { deciding.contains($0) } ?? false
                ActionCard(action: action, result: action.draftId.flatMap { bubble.decided[$0] },
                           failure: action.draftId.flatMap { bubble.failedActions[$0] },
                           canUndo: action.draftId.map { bubble.undo[$0] != nil } ?? false,
                           adjusting: action.draftId.flatMap { bubble.adjusting[$0] },
                           state: action.draftId.flatMap { bubble.states[$0] },
                           replaced: action.draftId.flatMap { bubble.replaced[$0] },
                           superseded: older,
                           busy: waits,
                           decide: { decide(action, $0) }, confirmSports: { confirmSports(action, $0) }, undo: { undoAction(action) },
                           reopen: { reopen(action) }, start: start,
                           adjust: { adjust(action, $0, $1) }, openPlan: openPlan)
            }
            if let food = bubble.food {
                FoodDraftCard(draft: food, logged: bubble.logged, ok: bubble.loggedOK, log: logFood)
            }
            if let summary = bubble.week {
                WeekSummaryCard(summary: summary, planNext: week.planNext)
                if let stoodOut = summary.stoodOut {
                    StoodOutCard(stoodOut: stoodOut)
                    if !week.started, let suggestion = stoodOut.suggestion {
                        CoachWords(text: [stoodOut.note, "*" + suggestion.question + "*"].compactMap { $0 }.joined(separator: " "))
                        CoachChips(chips: suggestion.actions.map(\.label)) { label in
                            if let action = suggestion.actions.first(where: { $0.label == label }) { week.step(action, suggestion) }
                        }
                        .disabled(week.busy)
                    }
                }
            }
            if let draft = bubble.weekDraft, draft.status != "undone" {
                WeekDraftCard(draft: draft, live: week.live, listAbove: week.listAbove, busy: week.busy, adjust: week.adjust, cannot: week.cannot,
                              save: week.save, undo: week.undo, openTraining: week.openTraining)
            }
            if let race = bubble.raceWeek {
                if let card = bubble.raceCard {
                    RaceWeekCard(week: race, chip: card)
                } else {
                    let chips = (race.chips ?? []).enumerated().filter { !bubble.raceTapped.contains($0.offset) }.map { $0.element }
                    if !chips.isEmpty { CoachChips(chips: chips, tap: raceChip) }
                }
            }
            // Under everything the answer brought (cards, memory lines), as at Bevel.
            if last, !bubble.mine, !bubble.text.isEmpty {
                AnswerActions(text: bubble.text, rating: bubble.rating, at: bubble.at, rate: rate, read: read, reading: reading)
            } else if reading, let read {
                StopReadingButton(stop: read)
            }
            // Suggested follow-ups (Nastavení kouče → Navazující otázky), only under the latest answer.
            if last, followUpsOn, !bubble.mine, !bubble.followUps.isEmpty, let askFollowUp {
                CoachFollowUps(questions: bubble.followUps, tap: askFollowUp)
            }
        }
        .frame(maxWidth: .infinity, alignment: bubble.mine ? .trailing : .leading)
        .padding(.leading, bubble.mine ? 56 : 0)
    }
}

/// A proposed change as a card (concept 09, 1/3 and 1/4): the workout's icon
/// and name, only the rows that change (Now and New), why, and Confirm /
/// Not now; once decided it folds to a tick, what happened and Undo. A
/// workout comes as Training's card instead (CoachWorkoutProposal).
struct ActionCard: View {
    let action: CoachAction
    let result: String?
    var failure: String? = nil
    var canUndo = false
    /// The quick change on its way, the chip greys out the others meanwhile.
    var adjusting: String? = nil
    /// A workout proposal: how it stands, what the day held before, a newer one below, a tap on its way.
    var state: CoachProposalLine.State? = nil
    var replaced: String? = nil
    var superseded = false
    var busy = false
    var decide: (Bool) -> Void
    /// Confirm on "Plan around your knee?" with the sports that rest.
    var confirmSports: ([String]) -> Void = { _ in }
    var undo: () -> Void = {}
    var reopen: () -> Void = {}
    var start: ((String) -> Void)? = nil
    var adjust: (String, String?) -> Void = { _, _ in }
    var openPlan: () -> Void = {}
    /// The preview before the last quick change (Těžší, Lehčí…), so the card shows
    /// what it changed: "10 → 12,5 kg" (Petr 2026-12-10, TF 669).
    @State private var before: CoachAction.Preview?
    /// "Plan around your knee?": the sports ticked to rest, all of them at first.
    @State private var resting: Set<String>?

    /// A card for today and one day only: a typed yes confirms it too (AI-4).
    /// Only the kinds the server takes a yes for (src/coach-chat-confirm.js
    /// confirmableToday): for any other card the hint would spend a message
    /// and change nothing (audit K12).
    static func yesConfirms(_ a: CoachAction, today: String = AppModel.localDate(Date())) -> Bool {
        guard a.draftId != nil, a.date == today else { return false }
        guard ["gym_swap", "gym_add", "gym_remove", "workout", "move"].contains(a.type) else { return false }
        // A move from or to another day needs the tap.
        return a.type != "move" || a.eventSnapshot?.date == nil || a.eventSnapshot?.date == today
    }

    private var health: Bool { action.type == "status" || action.type == "plan_around" }

    var body: some View {
        if action.type == "workout", let preview = action.preview, preview.workout != nil || preview.plan != nil {
            CoachWorkoutProposal(action: action, preview: preview, before: before, state: state ?? (result == nil ? .open : .confirmed), replaced: replaced,
                                 superseded: superseded, failure: failure, canUndo: canUndo, adjusting: adjusting, busy: busy,
                                 decide: decide, undo: undo, reopen: reopen, adjust: adjust, start: start)
                .onChange(of: preview) { old, _ in before = old }
        } else {
            plain
        }
    }

    private var plain: some View {
        VStack(alignment: .leading, spacing: 6) {
            card
            if result == nil, action.draftId != nil, Self.yesConfirms(action) {
                Text("Ťukni na Potvrdit, nebo prostě napiš ano.").font(Typo.caption).foregroundStyle(Palette.muted)
                    .padding(.leading, 4)
            }
        }
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 10) {
            if action.type == "plan" {
                PlanProposalBlock(action: action, decided: result != nil)
            } else if action.type == "plan_around" {
                PlanAroundBlock(action: action, resting: Binding(get: { resting ?? Set(action.sports ?? []) }, set: { resting = $0 }), decided: result != nil)
            } else {
                header
            }
            let rows = CoachChangeRow.rows(action)
            if result == nil, !rows.isEmpty {
                CoachChangeTable(rows: rows).padding(.top, 4)
            }
            if result == nil {
                if let detail = action.detail, !detail.isEmpty {
                    Text(detail).font(Typo.small).foregroundStyle(Palette.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if let reason = action.reason, !reason.isEmpty, action.type != "plan" {
                    Text(reason).font(Typo.small).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            if let result {
                Rectangle().fill(Palette.hairline).frame(height: 1).padding(.top, 2)
                doneRow(result, undoable: canUndo, undo: undo)
                if action.type == "plan", failure == nil {
                    Button(action: openPlan) {
                        HStack(spacing: 4) {
                            Text("Otevřít plán")
                            Image(systemName: "chevron.right").font(.caption2.weight(.bold))
                        }
                        .font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
                        .frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                }
            } else if action.draftId != nil {
                // One fixed place for the health line (D-KOUC-3): inside the card, above the buttons.
                if health {
                    Text("Trenérská rada, ne lékařská.").font(Typo.caption).foregroundStyle(Palette.muted)
                }
                HStack(spacing: 10) {
                    Button {
                        if action.type == "plan_around" { confirmSports(Array(resting ?? Set(action.sports ?? []))) } else { decide(true) }
                    } label: {
                        Text(verbatim: confirmTitle).font(.body.weight(.semibold)).foregroundStyle(Palette.onButton)
                            .frame(maxWidth: .infinity).frame(minHeight: 50)
                            .background(Palette.button, in: Capsule())
                    }
                    Button { decide(false) } label: {
                        Text("Teď ne").font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 18).frame(minHeight: 50)
                            .background(Palette.ink.opacity(0.05), in: Capsule())
                            .overlay(Capsule().strokeBorder(Palette.ink.opacity(0.08), lineWidth: 1))
                    }
                }
                .buttonStyle(.plain)
                .disabled(action.type == "plan_around" && (resting ?? Set(action.sports ?? [])).isEmpty)
                .padding(.top, 4)
                if let redFlag {
                    Text(verbatim: redFlag).font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                }
                if let failure {
                    Text(failure).font(Typo.caption).foregroundStyle(Palette.rust).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(cornerRadius: 26)
    }

    /// The workout's icon in its sport colour and the card's title in serif.
    private var header: some View {
        HStack(spacing: 12) {
            if action.type == "other_event", let type = action.otherType {
                OtherSports.disc(type, size: 40)
            } else if let sport = action.sport {
                Image(systemName: SportIcon.symbol(sport == "gym" ? "strength" : sport))
                    .scaledFont(16, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(Palette.Sport.color(sport))
                    .frame(width: 40, height: 40)
                    .background(Palette.Sport.color(sport).opacity(0.14), in: Circle())
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: cardTitle).font(Typo.heading(24, relativeTo: .title2)).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if let line = cardLine { Text(verbatim: line).font(Typo.small).foregroundStyle(Palette.muted) }
            }
        }
    }

    /// "Set Sick" on a status card (kouc-4), else Confirm.
    private var confirmTitle: String {
        // "Add for Saturday" (the concept's card).
        if action.type == "other_event", let date = action.date { return OtherSports.addFor(date) }
        // The food and drink cards say what they do (the concept's mockup).
        if let title = ["food_delete": "Smazat", "food_move": "Přesunout", "food_portion": "Upravit", "fluid_add": "Zapsat", "fluid_delete": "Smazat", "activity_log": "Zapsat", "feeling": "Změnit", "effort": "Zapsat", "week_sport_remove": "Odebrat", "sport_on": "Zapnout", "weight": "Zapsat", "journal": "Zapsat", "sleep_wake": "Nastavit", "activity_type": "Změnit", "plan_stop": "Ukončit", "race_move": "Posunout", "equipment_add": "Přidat", "notify_off": "Vypnout", "environment": "Změnit", "cycle_start": "Zapsat", "pill_log": "Zapsat", "pill_clear": "Zrušit záznam", "threshold": "Změnit", "wahoo_send": "Odeslat", "app_setting": action.setting == "notify_on" ? "Zapnout" : "Změnit"][action.type] { return L10n.tr(title) }
        guard action.type == "status" else { return L10n.tr("Potvrdit") }
        switch action.status {
        case "sick": return L10n.tr("Nastavit Nemoc")
        case "injured": return L10n.tr("Nastavit Zranění")
        default: return L10n.tr("Potvrdit")
        }
    }

    /// When to see a doctor, always under a Sick or pain card (D-KOUC-3).
    private var redFlag: String? {
        if action.type == "status", action.status == "sick" {
            return L10n.tr("Bolest na hrudi, mdloby, bušení srdce nebo dušnost v klidu ať před dalším tréninkem posoudí lékař.")
        }
        if action.type == "plan_around" || (action.type == "status" && action.status == "injured") {
            return L10n.tr("Bolest, která se zhoršuje, otok nebo bolest trvající déle než pár dní ať posoudí lékař nebo fyzioterapeut.")
        }
        return nil
    }

    /// The workout's own name when the card is about one, else the change.
    private var cardTitle: String {
        if CoachChangeRow.rows(action).isEmpty == false, let name = action.eventSnapshot?.name ?? action.activityName, !name.isEmpty { return name }
        return action.title
    }

    /// "Today", "Sun 15": when, under the name; a move has its days in the rows.
    private var cardLine: String? {
        guard cardTitle != action.title, action.type != "move", let date = action.date else { return nil }
        return date == AppModel.localDate(Date()) ? L10n.tr("Dnes") : Fmt.capitalized(Fmt.weekdayShort(date)) + " " + Fmt.dayNumber(date)
    }

    /// The decided card: an ink disc with a tick, what happened, and Undo.
    private func doneRow(_ text: String, undoable: Bool, undo: @escaping () -> Void) -> some View {
        HStack(spacing: 12) {
            Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Palette.onButton)
                .frame(width: 24, height: 24).background(Palette.button, in: Circle())
                .accessibilityHidden(true)
            Text(verbatim: text).font(Typo.body.weight(.medium)).foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            if undoable {
                Button(action: undo) {
                    Text("Vrátit").font(Typo.body.weight(.semibold)).foregroundStyle(Palette.ink)
                        .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }

}

/// The plan the coach proposes: its name, the weeks as bars, the race or the
/// start, the length, the sessions and time a week, the days, and the running
/// plan it would end (mockups/kouc-plan).
struct PlanProposalBlock: View {
    let action: CoachAction
    var decided = false

    private var dayNames: [String] { Fmt.weekdaysFromMonday.map { L10n.language == "en" ? $0 : $0.inSentence } }

    var body: some View {
        let card = action.trainingPlan
        VStack(alignment: .leading, spacing: 8) {
            Label(L10n.tr("Tréninkový plán"), systemImage: "calendar").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
            Text(verbatim: action.planName ?? "").font(Typo.heading(22)).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
            if let weeks = card?.weeks, !weeks.isEmpty {
                PlanWeeksChart(bars: weeks.map { PlanWeeksChart.Bar(week: $0.week, phase: $0.race == true ? "race" : $0.phase, value: Double(max($0.minutes, 1)), minutes: $0.minutes, done: nil) }, compact: true)
            }
            VStack(spacing: 0) {
                ForEach(rows, id: \.0) { row in
                    HStack {
                        Text(verbatim: row.0).foregroundStyle(Palette.secondary)
                        Spacer(minLength: 8)
                        Text(verbatim: row.1).foregroundStyle(Palette.ink).fontWeight(.medium).monospacedDigit()
                    }
                    .font(Typo.caption)
                    .padding(.vertical, 7)
                    .overlay(alignment: .top) { Rectangle().fill(Palette.ink.opacity(0.1)).frame(height: 1) }
                }
            }
            if let days = card?.days, !days.isEmpty {
                HStack(spacing: 5) {
                    ForEach(0..<7, id: \.self) { i in
                        let on = days.contains(i)
                        Text(verbatim: dayNames[i])
                            .font(.caption.weight(.medium))
                            .foregroundStyle(on ? Palette.onButton : Palette.faint)
                            .frame(width: 30, height: 26)
                            .background(on ? Palette.button : Palette.ink.opacity(0.06), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(days.map { dayNames[$0] }.joined(separator: ", "))
            }
            if !decided, let old = card?.replaces {
                Label(L10n.f("Ukončí plán %@", old.name) + (old.started == true ? (old.week.map { w in " (\(w)/\(old.weeksCount ?? w))" } ?? "") : ""), systemImage: "exclamationmark.triangle")
                    .font(Typo.caption.weight(.medium)).foregroundStyle(Palette.amber)
                    .padding(.horizontal, 10).padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Palette.amber.opacity(0.08), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
        }
    }

    /// "Závod: ne 21. 3., 21,1 km", "Délka: 12 týdnů od 28. 12.", "Týdně: 4 běhy, 3–6 h".
    private var rows: [(String, String)] {
        var out: [(String, String)] = []
        let day = { (d: String) in Fmt.weekdayShort(d) + " " + Fmt.dayMonth(d) }
        let weeks = action.weeksCount ?? action.trainingPlan?.weeks.count ?? 0
        let length = L10n.plural("%lld týdnů", weeks)
        if let race = action.raceDate {
            out.append((L10n.tr("Závod"), day(race) + (action.raceKm.map { ", " + raceDistance($0) } ?? "")))
            out.append((L10n.tr("Délka"), action.startDate.map { L10n.plural("%lld týdnů od %@", weeks, Fmt.dayMonth(action.firstDay ?? $0)) } ?? length))
        } else {
            if let start = action.firstDay ?? action.startDate { out.append((L10n.tr("Začátek"), day(start))) }
            out.append((L10n.tr("Délka"), length))
        }
        if let card = action.trainingPlan, let n = card.sessions, n > 0 {
            var text: String = switch action.sport {
            case "run": L10n.plural("%lld běhů", n)
            case "ride": L10n.plural("%lld jízd", n)
            default: L10n.plural("%lld tréninků", n)
            }
            if let m = card.minutes, let lo = m.first, let hi = m.last, hi > 0 {
                let h = { (x: Int) in String(format: "%.0f", (Double(x) / 60).rounded()) }
                text += ", " + (h(lo) == h(hi) ? h(hi) : h(lo) + "–" + h(hi)) + " h"
            }
            out.append((L10n.tr("Týdně"), text))
        }
        return out
    }
}

/// ☰ in the coach: every conversation by the day it was last written in,
/// search and a new one on top, what the coach remembers over the list and the
/// settings at the bottom. A word in the search field lists the chats it was
/// written in instead.
struct ChatsPanel: View {
    @Environment(AppModel.self) private var model
    /// The conversation on screen, marked in the list.
    var current: Int?
    var close: () -> Void
    var newChat: () -> Void
    /// The chat, and with a search result the message to show.
    var open: (Int, Int?) -> Void
    var memory: () -> Void
    /// The demo's and the snapshots' list.
    var preview: [ChatSummary] = []
    @State private var chats: [ChatSummary] = []
    @State private var loading = true
    @State private var query = ""
    /// nil while nothing is searched (fewer than 2 letters) or the search is on its way.
    @State private var results: [ChatSearchResult]?
    @State private var searchFailed = false
    @State private var searchTry = 0
    @State private var showSettings = false
    @State private var confirmDeleteAll = false
    @State private var deleteFailed: String?
    @AppStorage("coach.defaultGhost") private var defaultGhost = false

    private var searchText: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Color.black.opacity(0.35).ignoresSafeArea()
                    .onTapGesture(perform: close)
                    .accessibilityLabel(L10n.tr("Zavřít"))
                    .accessibilityAddTraits(.isButton)
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 10) {
                        searchField
                        CoachRoundButton(name: L10n.tr("Nová konverzace"), action: { newChat(); close() }) {
                            Image(systemName: "square.and.pencil").scaledFont(17, weight: .medium, cap: .denseCap)
                        }
                    }
                    .padding(.horizontal, 16).padding(.top, 10)

                    Button { close(); memory() } label: {
                        HStack(spacing: 14) {
                            Image(systemName: "bookmark").scaledFont(16, weight: .medium, cap: .denseCap).frame(width: 20)
                            Text("Co si kouč pamatuje").font(Typo.body.weight(.semibold))
                            Spacer(minLength: 0)
                        }
                        .foregroundStyle(CoachLook.ink)
                        .padding(.horizontal, 20).frame(minHeight: 50)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 12)

                    // Compact flat chat history (no huge per-day section headers).
                    List {
                        if searchText.count >= 2 {
                            found
                        } else {
                            if !chats.isEmpty {
                                Section {
                                    ForEach(chats) { chat in row(chat) }
                                        .onDelete { offsets in
                                            let ids = offsets.map { chats[$0].id }, before = chats
                                            chats.removeAll { ids.contains($0.id) }
                                            // A chat the server kept comes back with a note (audit K4).
                                            Task {
                                                var kept: [Int] = []
                                                for id in ids { do { try await model.api.deleteChat(id: id) } catch { kept.append(id) } }
                                                WeekProposalState.changed()
                                                guard !kept.isEmpty else { return }
                                                let now = Set(chats.map(\.id))
                                                chats = before.filter { now.contains($0.id) || kept.contains($0.id) }
                                                deleteFailed = L10n.tr("Konverzace se nepodařilo smazat. Zkus to znovu, až budeš online.")
                                            }
                                        }
                                } header: {
                                    Text(verbatim: L10n.pick("Chaty", "Chats"))
                                        .font(Typo.small.weight(.semibold))
                                        .foregroundStyle(CoachLook.muted)
                                        .textCase(nil)
                                        .listRowInsets(EdgeInsets(top: 8, leading: 20, bottom: 4, trailing: 20))
                                }
                            } else if !loading {
                                Text("Zatím žádné konverzace.").font(Typo.small).foregroundStyle(Palette.muted)
                                    .listRowBackground(Color.clear)
                                    .listRowSeparator(.hidden)
                            }
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .environment(\.defaultMinListRowHeight, 44)

                    Rectangle().fill(CoachLook.line).frame(height: 1).padding(.horizontal, 16)
                    Button { showSettings = true } label: {
                        HStack(spacing: 14) {
                            Image(systemName: "gearshape").scaledFont(17, weight: .regular, cap: .denseCap).frame(width: 20)
                            Text(verbatim: L10n.pick("Nastavení kouče", "Coach settings")).font(Typo.body.weight(.semibold))
                            Spacer(minLength: 0)
                        }
                        .foregroundStyle(CoachLook.ink)
                        .padding(.horizontal, 20).frame(minHeight: 54)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                .frame(width: min(360, geo.size.width * 0.82))
                .frame(maxHeight: .infinity)
                .background {
                    LinearGradient(stops: [.init(color: CoachLook.middle, location: 0), .init(color: CoachLook.back, location: 0.4)], startPoint: .top, endPoint: .bottom)
                        .ignoresSafeArea()
                }
            }
        }
        .sheet(isPresented: $showSettings) {
            CoachSettingsSheet(
                defaultGhost: $defaultGhost,
                openMemory: { showSettings = false; close(); memory() },
                openPro: { showSettings = false; Paywall.present(model) },
                deleteAll: { confirmDeleteAll = true },
                resync: { await resync() },
                hasChats: !chats.isEmpty
            )
            .presentationDetents([.large])
            .presentationCornerRadius(34)
            .presentationBackground {
                CoachSettingsSheet.backdrop
            }
        }
        .alert(L10n.tr("Smazat všechny konverzace?"), isPresented: $confirmDeleteAll) {
            Button(L10n.tr("Zrušit"), role: .cancel) {}
            Button(L10n.tr("Smazat vše"), role: .destructive) {
                // All of them on the server in one request, beyond the loaded list;
                // the list empties only once that went through.
                Task {
                    do {
                        try await model.api.deleteAllChats()
                        chats.removeAll()
                        deleteFailed = nil
                    } catch {
                        deleteFailed = L10n.tr("Konverzace se nepodařilo smazat. Zkus to znovu, až budeš online.")
                    }
                }
            }
        } message: {
            Text(L10n.tr("Smaže se celá historie chatu s koučem. Paměť kouče zůstane."))
        }
        .alert(deleteFailed ?? "", isPresented: Binding(get: { deleteFailed != nil }, set: { if !$0 { deleteFailed = nil } })) {
            Button(L10n.tr("OK"), role: .cancel) {}
        }
        .task {
            defer { loading = false }
            guard !model.demo else { chats = preview; return }
            // The phone's copy of the last 14 days at once, then the server's list.
            if let cached = CoachChatCache.loadList(), !cached.isEmpty {
                chats = cached
                loading = false
            }
            if let fresh = try? await model.api.chats() { chats = fresh }
        }
        // Searched once the typing stops for a moment, so not every letter reads the chats.
        .task(id: [searchText, String(searchTry)]) {
            results = nil
            searchFailed = false
            let text = searchText
            guard text.count >= 2, !model.demo else { return }
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return }
            let found = try? await model.api.searchChats(text)
            guard !Task.isCancelled else { return }
            // A failed search says so with Try again, not a spinner for ever (audit K6).
            if let found { results = found } else { searchFailed = true }
        }
    }

    /// Znovu načíst historii chatů: the phone's copy goes, the server's list comes again. Nothing is deleted on the server.
    private func resync() async {
        CoachChatCache.clear()
        guard !model.demo else { return }
        if let fresh = try? await model.api.chats() { chats = fresh }
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").scaledFont(14, cap: .denseCap).foregroundStyle(Palette.muted)
            TextField("Hledat", text: $query, prompt: Text(L10n.tr("Hledat")).foregroundStyle(CoachLook.muted))
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !query.isEmpty {
                Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.faint) }
                    .accessibilityLabel("Smazat hledání")
            }
        }
        .font(Typo.body)
        .padding(.horizontal, 14).frame(minHeight: 46)
        .coachGlass(in: Capsule())
    }

    /// The chats with the word: the title, the day and the sentence it is in.
    @ViewBuilder private var found: some View {
        if let results {
            Section {
                ForEach(results) { result in
                    Button { open(result.chatId, result.messageId); close() } label: {
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Text(result.title ?? L10n.tr("Konverzace")).font(Typo.bodyStrong).foregroundStyle(Palette.ink).lineLimit(1)
                                Spacer(minLength: 0)
                                if let date = Self.date(result.createdAt) {
                                    Text(Self.title(AppModel.localDate(date))).font(Typo.caption).foregroundStyle(Palette.muted)
                                }
                            }
                            (Text(L10n.tr(result.role == "user" ? "Ty" : "Kouč") + ": ").foregroundColor(Palette.muted)
                                + Text(Self.marked(result.snippet, searchText)).foregroundColor(Palette.secondary))
                                .font(Typo.small).lineLimit(2)
                        }
                    }
                    .buttonStyle(.plain)
                    .listRowBackground(Color.clear)
                }
                if results.isEmpty {
                    Text("Nic jsme nenašli.").font(Typo.small).foregroundStyle(Palette.muted)
                        .listRowBackground(Color.clear)
                }
            } header: {
                if !results.isEmpty { SectionLabel(text: L10n.plural("%lld konverzací", results.count)) }
            }
        } else if searchFailed {
            VStack(alignment: .leading, spacing: 6) {
                Text("Hledání se nepodařilo.").font(Typo.small).foregroundStyle(Palette.muted)
                Button { searchTry += 1 } label: {
                    Text("Zkusit znovu").font(Typo.bodyStrong).foregroundStyle(Palette.ink).frame(minHeight: 44)
                }
                .buttonStyle(.plain)
            }
            .listRowBackground(Color.clear)
        } else {
            ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
    }

    /// The searched word marked wherever it is in the text, whatever its case and accents.
    static func marked(_ text: String, _ word: String) -> AttributedString {
        var out = AttributedString(text)
        guard !word.isEmpty else { return out }
        var from = text.startIndex
        while let range = text.range(of: word, options: [.caseInsensitive, .diacriticInsensitive], range: from..<text.endIndex) {
            if let marked = Range(range, in: out) {
                // The SwiftUI keys by name: UIKit has attributes of the same names.
                out[marked][AttributeScopes.SwiftUIAttributes.BackgroundColorAttribute.self] = Palette.amberSoft
                out[marked][AttributeScopes.SwiftUIAttributes.ForegroundColorAttribute.self] = Palette.ink
            }
            from = range.upperBound
        }
        return out
    }

    private func row(_ chat: ChatSummary) -> some View {
        Button { open(chat.id, nil); close() } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(chat.title ?? L10n.tr("Konverzace"))
                    .font(Typo.body.weight(.semibold)).foregroundStyle(CoachLook.ink).lineLimit(1)
                if let date = Self.date(chat.updatedAt) {
                    Text(verbatim: Self.compactDate(date))
                        .font(Typo.small).foregroundStyle(CoachLook.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 8).padding(.vertical, 8)
            .background(chat.id == current ? CoachLook.soft : .clear, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(chat.id == current ? .isSelected : [])
        .listRowInsets(EdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12))
        .listRowSeparator(.hidden)
        .listRowBackground(Color.clear)
    }

    /// Compact date subtitle for each row: "10:42" today, "Yesterday", "Monday" or "Nov 11".
    static func compactDate(_ date: Date) -> String {
        let day = AppModel.localDate(date)
        let today = AppModel.localDate(Date())
        if day == today { return ClockText.format(date) }
        if day == ISODay.shift(today, -1) { return L10n.tr("Včera") }
        if day < today, day > ISODay.shift(today, -7) { return Fmt.capitalized(Fmt.weekdayTitle(day)) }
        let f = DateFormatter()
        f.locale = Fmt.locale
        f.setLocalizedDateFormatFromTemplate("MMMd")
        return f.string(from: date)
    }

    /// The server's "2026-10-28 18:32:10" is UTC.
    static func date(_ text: String?) -> Date? {
        guard let text else { return nil }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        return f.date(from: text)
    }

    /// The chats by the phone's day they were last written in, newest first (the server's order).
    struct Day: Identifiable {
        let day: String
        var chats: [ChatSummary]
        var id: String { day }
    }

    static func days(_ chats: [ChatSummary]) -> [Day] {
        var out: [Day] = []
        for chat in chats {
            let day = date(chat.updatedAt).map { AppModel.localDate($0) } ?? ""
            if let i = out.firstIndex(where: { $0.day == day }) { out[i].chats.append(chat) } else { out.append(Day(day: day, chats: [chat])) }
        }
        return out
    }

    /// "Dnes", "Včera" or "Po 26. října".
    static func title(_ day: String) -> String {
        let today = AppModel.localDate(Date())
        if day == today { return "Dnes" }
        if day == AppModel.shift(today, by: -1) { return "Včera" }
        guard !day.isEmpty else { return "Konverzace" }
        return Fmt.capitalized(Fmt.weekdayShort(day)) + " " + Fmt.dayMonth(day)
    }
}

/// The coach's bubble while he prepares an answer: the dots, what he is doing
/// ("Kouč čte tvoje data…", then the server's next steps) and, from 3 s, the
/// seconds, so a long wait never looks stuck.
struct CoachThinking: View {
    let text: String
    /// When the wait began; nil: when the bubble appeared.
    var since: Date? = nil

    var body: some View {
        CoachWaitRow(text: text, since: since)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .cardSurface(cornerRadius: 18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.trailing, 40)
    }
}

/// The same inside a card that has its own background (or under an answer
/// still being finished): the row, no bubble.
struct CoachThinkingLine: View {
    let text: String
    var since: Date? = nil

    var body: some View {
        CoachWaitRow(text: text, since: since)
    }
}

/// One row wherever the app waits for AI: the dots, the step and, from 3 s, a
/// faint "4 s" after it as its own label. VoiceOver reads the step only, not the seconds.
struct CoachWaitRow: View {
    let text: String
    var since: Date? = nil
    @State private var appeared = Date()

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            CoachDots(size: 6, spacing: 4)
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let seconds = Int(context.date.timeIntervalSince(since ?? appeared))
                HStack(spacing: 8) {
                    Text(verbatim: text).foregroundStyle(Palette.muted)
                        .contentTransition(.opacity)
                        .animation(.easeInOut(duration: 0.25), value: text)
                    if seconds >= 3 {
                        Text(verbatim: L10n.f("%lld s", seconds)).foregroundStyle(Palette.faint).monospacedDigit()
                    }
                }
                .font(Typo.small)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
    }
}

/// Dots that light up one after another (every AI wait, the welcome's demo);
/// still with Reduce Motion and in Low Power Mode.
struct CoachDots: View {
    var count = 3
    var size: CGFloat = 7
    var spacing: CGFloat = 5
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let still = reduceMotion || LowPower.shared.on
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: still)) { context in
            let t = context.date.timeIntervalSinceReferenceDate
            HStack(spacing: spacing) {
                ForEach(0..<count, id: \.self) { i in
                    Circle().fill(Palette.ink)
                        .frame(width: size, height: size)
                        .opacity(still ? 0.55 : opacity(t, i))
                }
            }
        }
        .accessibilityHidden(true)
    }

    /// Each dot brightens in turn, once a second.
    private func opacity(_ t: TimeInterval, _ i: Int) -> Double {
        let phase = (t - Double(i) * 0.18).truncatingRemainder(dividingBy: 1.0)
        return 0.25 + 0.75 * max(0, sin(phase * .pi))
    }
}

/// AI kouč settings, opened from the bottom of the conversations drawer
/// (approved screen coach-settings, Petr 2026-12-23): the AI coach switch,
/// Usage (weekly limit and extra messages, greyed out without Pro),
/// Customization, Memory and temporary chat, what the coach may read (the same
/// GDPR art. 9 consents as Soukromí a data) and Your data.
struct CoachSettingsSheet: View {
    /// The sheet's own light at the top, over the paper.
    static var backdrop: some View {
        LinearGradient(stops: [.init(color: CoachLook.top, location: 0), .init(color: CoachLook.back, location: 0.26)], startPoint: .top, endPoint: .bottom)
    }

    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Binding var defaultGhost: Bool
    var openMemory: () -> Void
    var openPro: () -> Void
    var deleteAll: () -> Void
    /// Znovu načíst historii chatů: the drawer's list again from the server.
    var resync: () async -> Void = {}
    var hasChats: Bool

    @AppStorage("coach.followUpsOn") private var followUpsOn = true
    @State private var status: SubscriptionStatus?
    /// The subscription didn't load: the weekly card says so, not "no limit" (audit K7).
    @State private var usageFailed = false
    @State private var packs: CoachPacks?
    @State private var memoryOff = false
    @State private var memoryLoaded = false
    @State private var journalOn = false
    @State private var shareSensitive = false
    /// Not loaded, so a switch can't tell whether the sharing is on.
    @State private var journalFailed = false
    @State private var cycleFailed = false
    @State private var askingAI = false
    @State private var askingSensitive = false
    @State private var askingCycle = false
    @State private var showPacks = false
    @State private var confirmClearMemory = false
    @State private var saving = false
    @State private var resyncing = false
    @State private var notice: String?
    @State private var error: String?

    private var isPro: Bool {
        status?.hasAI == true || status?.pilot == true || ProStore.shared.entitled
    }
    private var cycleOn: Bool { model.cycle?.enabled == true }
    private var cycleShared: Bool { model.cycle?.settings?.shareWithCoach == true }
    private var aiOn: Bool { !model.aiOff }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    group {
                        toggleRow(L10n.tr("AI kouč"), L10n.pick("Chytrý průvodce tréninkem, spánkem, jídlem a cíli.", "A smart guide for your training, sleep, nutrition and goals."),
                                  isOn: Binding(get: { aiOn }, set: { on in if on { askingAI = true } else { Task { await setAI(false) } } }),
                                  disabled: saving || model.demo)
                    }

                    header(L10n.tr("Využití"))
                    usage

                    header(L10n.tr("Přizpůsobení"))
                    group {
                        toggleRow(L10n.tr("Navazující otázky"), L10n.pick("Pod odpovědí ukázat 2–3 otázky, na které se můžeš zeptat dál.", "Show 2–3 questions you can ask next under the answer."), isOn: $followUpsOn)
                    }

                    header(L10n.pick("Paměť a dočasný chat", "Memory and temporary chat"))
                    group {
                        toggleRow(L10n.tr("Používat paměť kouče"), L10n.pick("Kouč si pamatuje tvé cíle, preference a omezení.", "The coach remembers your goals, preferences and limits."),
                                  isOn: Binding(get: { !memoryOff }, set: { on in Task { await setMemory(on) } }),
                                  disabled: !memoryLoaded || model.demo)
                        divider
                        linkRow(L10n.tr("Co si kouč pamatuje"), L10n.tr("Cíle, preference, vybavení a omezení."), action: openMemory)
                        divider
                        toggleRow(L10n.tr("Výchozí dočasný chat"), L10n.pick("Otevírat nové chaty v dočasném režimu.", "Open new chats in temporary mode."), isOn: $defaultGhost)
                    }

                    header(L10n.tr("Sdílení dat s koučem"))
                    group {
                        toggleRow(L10n.tr("Kouč ví o cyklu"),
                                  cycleFailed ? notLoaded : L10n.tr(!aiOn ? "Nejdřív zapni AI kouče" : !cycleOn ? "Nejdřív zapni sledování cyklu" : "Kouč vidí, ve které části cyklu jsi."),
                                  isOn: Binding(get: { cycleShared }, set: { on in if on { askingCycle = true } else { Task { await setCycle(false) } } }),
                                  disabled: saving || model.demo || ((!aiOn || !cycleOn) && !cycleShared))
                        divider
                        toggleRow(L10n.tr("Citlivé položky z Deníku"),
                                  journalFailed ? notLoaded : !aiOn ? L10n.tr("Nejdřív zapni AI kouče") : !journalOn ? L10n.tr("Nejdřív zapni Deník")
                                      : L10n.pick("Nálada, úzkost, konopí, CBD a léky.", "Mood, anxiety, cannabis, CBD and medication."),
                                  isOn: Binding(get: { shareSensitive }, set: { on in if on { askingSensitive = true } else { Task { await setSensitive(false) } } }),
                                  disabled: saving || model.demo || ((!aiOn || !journalOn) && !shareSensitive))
                    }

                    header(L10n.pick("Tvoje data", "Your data"))
                    group {
                        linkRow(L10n.tr(resyncing ? "Načítám…" : "Znovu načíst historii chatů"), L10n.pick("Načte tvoje chaty znovu. Nic nesmaže.", "Loads your chats again. Deletes nothing."), chevron: false) {
                            Task {
                                resyncing = true
                                await resync()
                                resyncing = false
                                notice = L10n.tr("Historie chatů je znovu načtená ze serveru.")
                            }
                        }
                        .disabled(resyncing || model.demo)
                        if hasChats {
                            divider
                            linkRow(L10n.tr("Smazat všechny konverzace"), color: CoachLook.red, chevron: false) {
                                dismiss()
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { deleteAll() }
                            }
                        }
                        divider
                        linkRow(L10n.tr("Vymazat paměť kouče"), color: CoachLook.red, chevron: false) { confirmClearMemory = true }
                            .disabled(model.demo)
                    }
                    if let notice {
                        Text(verbatim: notice).font(Typo.small).foregroundStyle(CoachLook.green)
                            .frame(maxWidth: .infinity).padding(.top, 12)
                    }
                    if let error {
                        Text(verbatim: error).font(Typo.small).foregroundStyle(CoachLook.red)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.horizontal, 4).padding(.top, 12)
                    }
                    Text("Aurin není zdravotnický prostředek a nediagnostikuje, neléčí ani nepředchází nemocem. Při potížích se vždy poraď s lékařem.")
                        .font(Typo.small).foregroundStyle(CoachLook.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 4).padding(.top, 22)
                }
                .padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 44)
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                HStack {
                    Text(verbatim: L10n.pick("Nastavení kouče", "Coach settings")).font(Typo.heading(29, relativeTo: .title)).foregroundStyle(CoachLook.ink)
                        .accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 12)
                    CoachRoundButton(name: L10n.tr("Zavřít"), action: { dismiss() }) {
                        Image(systemName: "xmark").scaledFont(15, weight: .semibold, cap: .denseCap)
                    }
                }
                .padding(.leading, 20).padding(.trailing, 20).padding(.top, 18).padding(.bottom, 10)
            }
            // Inside the stack too: its own white or black page would cover the sheet's background.
            .background { Self.backdrop.ignoresSafeArea() }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(isPresented: $showPacks) { CoachPacksView() }
            .onChange(of: showPacks) { _, open in if !open { Task { await loadUsage() } } }
        }
        .environment(\.cardZoom, nil)
        .sheet(isPresented: $askingAI) {
            SheetFrame(title: "AI kouč") {
                VStack(spacing: 10) {
                    AIConsentCard(allow: { try await model.api.allowAI() }) {
                        model.setAIOff(false)
                        error = nil
                        askingAI = false
                    }
                    SecondaryButton(title: "Teď ne") { askingAI = false }
                }
            }
            .glassSheetBackground()
        }
        .sheet(isPresented: $askingSensitive) {
            JournalSensitiveConsentSheet { Task { await setSensitive(true) } }
        }
        .sheet(isPresented: $askingCycle) {
            CoachCycleConsentSheet(isOn: cycleShared) { Task { await setCycle(true) } }
        }
        .alert(L10n.tr("Vymazat paměť kouče?"), isPresented: $confirmClearMemory) {
            Button(L10n.tr("Zrušit"), role: .cancel) {}
            Button(L10n.tr("Vymazat"), role: .destructive) { Task { await clearMemory() } }
        } message: {
            Text(L10n.tr("Kouč zapomene všechno, co si o tobě pamatuje, i poznámky z nedávných chatů. Konverzace zůstanou."))
        }
        .task { await load() }
    }

    // MARK: Parts

    @ViewBuilder private var usage: some View {
        if status != nil, !isPro {
            HStack(spacing: 12) {
                AurinMark(size: 32, gold: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Více prostoru pro chat").font(Typo.body.weight(.semibold)).foregroundStyle(CoachLook.ink)
                    Text("Odemkni AI kouče a týdenní limit s Aurin Pro.")
                        .font(Typo.small).foregroundStyle(CoachLook.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                Button(action: openPro) {
                    Text("Získat Pro").font(Typo.small.weight(.semibold))
                        .foregroundStyle(CoachLook.onButton)
                        .padding(.horizontal, 14).frame(minHeight: 44)
                        .background(CoachLook.button, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            .padding(14)
            .background(CoachLook.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .padding(.bottom, 10)
        }
        group {
            weeklyLimit
            divider
            extraMessages
            if isPro {
                divider
                linkRow(L10n.tr("Spravovat zprávy navíc")) { showPacks = true }.disabled(model.demo)
            }
        }
    }

    private var weeklyLimit: some View {
        let allowance = status?.coachAllowance
        let used: Double = {
            guard isPro, let a = allowance, a.limit > 0 else { return 0 }
            return min(1, max(0, Double(a.used) / Double(a.limit)))
        }()
        let percent = Int((used * 100).rounded())
        let trailing: String = isPro && allowance != nil ? L10n.f("%lld %% využito", percent) : ""
        let subtitle: String = {
            guard isPro else { return L10n.tr("Dostupné s Aurin Pro") }
            // Only a loaded status without an allowance is no limit; before it loads, nothing yet.
            guard status != nil else { return usageFailed ? L10n.tr("Limit se nepodařilo načíst. Zkus to znovu později.") : " " }
            guard allowance != nil else { return L10n.tr("Bez týdenního limitu") }
            return String(format: L10n.pick("Zbývá %lld %%.", "%lld%% left."), 100 - percent) + " " + (CoachAllowance.tomorrow(allowance?.resetsOn) ? L10n.pick("Obnoví se zítra.", "It renews tomorrow.") : L10n.pick("Obnoví se v pondělí.", "It renews on Monday."))
        }()
        return usageRow(title: "Týdenní limit", trailing: trailing, fraction: isPro ? used : 0.04, subtitle: subtitle)
    }

    private var extraMessages: some View {
        let total = (packs?.purchases ?? []).filter { $0.counted && !$0.refunded }.reduce(0) { $0 + $1.messages }
        let left = packs?.left ?? status?.coachAllowance?.extra ?? 0
        let base = max(total, left)
        // As the weekly limit: the part used, in percent (Petr 2026-12-10).
        let fraction: Double = isPro && base > 0 ? min(1, max(0, Double(base - left) / Double(base))) : 0
        let percent = Int((fraction * 100).rounded())
        let trailing: String = isPro ? L10n.f("%lld %% využito", percent) : ""
        let subtitle: String = {
            guard isPro else { return L10n.tr("Dostupné s Aurin Pro") }
            guard base > 0 else { return L10n.tr("Zatím žádné zprávy navíc") }
            return String(format: L10n.pick("Zbývá %lld %%.", "%lld%% left."), 100 - percent) + " "
                + L10n.pick("Čerpají se až po týdenním limitu. Nepropadají.", "Used only after your weekly limit. They never expire.")
        }()
        return usageRow(title: "Zprávy navíc", trailing: trailing, fraction: isPro ? fraction : 0.04, subtitle: subtitle)
    }

    private func usageRow(title: String, trailing: String, fraction: Double, subtitle: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(L10n.tr(title)).font(Typo.body.weight(.semibold))
                Spacer(minLength: 8)
                if !trailing.isEmpty { Text(verbatim: trailing).font(Typo.small).monospacedDigit() }
            }
            .foregroundStyle(CoachLook.ink)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(CoachLook.soft)
                    if fraction > 0 {
                        Capsule().fill(fraction >= 0.9 ? Palette.amber : CoachLook.switchOn).frame(width: max(7, geo.size.width * fraction))
                    }
                }
            }
            .frame(height: 7)
            .padding(.top, 9).padding(.bottom, 7)
            Text(verbatim: subtitle).font(Typo.small).foregroundStyle(CoachLook.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 16).padding(.vertical, 13)
        .opacity(isPro ? 1 : 0.45)
        .accessibilityElement(children: .combine)
    }

    private func header(_ text: String) -> some View {
        Text(verbatim: text).font(Typo.small.weight(.semibold)).foregroundStyle(CoachLook.ink)
            .padding(.horizontal, 4).padding(.top, 22).padding(.bottom, 8)
            .accessibilityAddTraits(.isHeader)
    }

    private func group<Rows: View>(@ViewBuilder _ rows: () -> Rows) -> some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return VStack(spacing: 0) { rows() }
            .background(CoachLook.card, in: shape)
            .overlay(shape.strokeBorder(CoachLook.line, lineWidth: 1).allowsHitTesting(false))
    }

    private var divider: some View { Rectangle().fill(CoachLook.line).frame(height: 1) }

    private func toggleRow(_ title: String, _ subtitle: String, isOn: Binding<Bool>, disabled: Bool = false) -> some View {
        Toggle(isOn: isOn) { rowText(title, subtitle) }
            .tint(CoachLook.switchOn)
            .disabled(disabled)
            .padding(.horizontal, 16).padding(.vertical, 11)
    }

    private func linkRow(_ title: String, _ subtitle: String? = nil, color: Color = CoachLook.ink, chevron: Bool = true, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                rowText(title, subtitle, color: color)
                Spacer(minLength: 0)
                if chevron {
                    Image(systemName: "chevron.right").scaledFont(12, weight: .semibold, cap: .denseCap).foregroundStyle(CoachLook.muted)
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 11)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func rowText(_ title: String, _ subtitle: String?, color: Color = CoachLook.ink) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: title).font(Typo.body.weight(.semibold)).foregroundStyle(color)
            if let subtitle {
                Text(verbatim: subtitle).font(Typo.small).foregroundStyle(CoachLook.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .multilineTextAlignment(.leading)
    }

    // MARK: Loading and saving

    private func load() async {
        if model.cycle == nil { await model.loadCycle() }
        cycleFailed = model.cycle == nil && !model.demo
        guard !model.demo else {
            status = SubscriptionStatus.demo
            journalOn = true
            memoryLoaded = true
            return
        }
        await loadUsage()
        if let screen = try? await model.api.coachMemoryScreen() {
            memoryOff = screen.memoryOff
            memoryLoaded = true
        }
        if let catalog = try? await model.api.journalCatalog() {
            journalOn = catalog.enabled ?? true
            shareSensitive = catalog.shareSensitive ?? false
        } else {
            journalFailed = true
        }
    }

    private var notLoaded: String { L10n.pick("Nepodařilo se načíst. Zkus to znovu později.", "Couldn’t load. Try again later.") }

    private func loadUsage() async {
        guard !model.demo else { return }
        if let s = try? await model.api.subscription() { status = s; usageFailed = false } else if status == nil { usageFailed = true }
        if isPro { packs = try? await model.api.coachPacks() }
    }

    private func setAI(_ on: Bool) async {
        saving = true
        defer { saving = false }
        do {
            try await model.api.setAI(on)
            model.setAIOff(!on)
            error = nil
        } catch {
            self.error = L10n.f("Změna se neuložila: %@", error.localizedDescription)
        }
    }

    private func setMemory(_ on: Bool) async {
        let before = memoryOff
        memoryOff = !on
        do {
            let screen = try await model.api.changeMemoryScreen(["memoryOff": .bool(!on)])
            memoryOff = screen.memoryOff
            error = nil
        } catch {
            memoryOff = before
            self.error = error.localizedDescription
        }
    }

    private func setCycle(_ on: Bool) async {
        saving = true
        defer { saving = false }
        do {
            try await model.saveCycleSettings(["shareWithCoach": .bool(on)])
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func setSensitive(_ on: Bool) async {
        saving = true
        defer { saving = false }
        do {
            try await model.api.setJournalOptions(["shareSensitive": .bool(on)])
            shareSensitive = on
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Every memory, past one and recent chat note forgotten on the server; the conversations stay.
    private func clearMemory() async {
        saving = true
        defer { saving = false }
        do {
            var screen = try await model.api.coachMemoryScreen()
            for memory in screen.memories { screen = try await model.api.changeMemoryScreen(["forget": .string(memory.text)]) }
            for past in screen.pastMemories { screen = try await model.api.changeMemoryScreen(["forgetPast": .string(past.text)]) }
            for note in screen.recentChats { screen = try await model.api.changeMemoryScreen(["forgetNote": .string(note.day)]) }
            error = nil
            notice = L10n.tr("Paměť kouče je vymazaná.")
        } catch {
            self.error = error.localizedDescription
        }
    }
}


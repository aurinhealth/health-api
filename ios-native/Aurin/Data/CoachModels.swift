import Foundation

/// The final answer of POST /app/api/assistant (src/coach-assistant.js), also
/// the `result` of the stream's "done" line.
struct AssistantResult: Decodable, Equatable {
    let status: String?
    let answer: String?
    let incomplete: Bool?
    let chatId: Int?
    /// The stored answer: copy and the thumbs under it point to it.
    var messageId: Int? = nil
    let actions: [CoachAction]?
    let memorySaved: String?
    /// Pictures to draw under the answer from the app's own data:
    /// form, recovery, sleep, nutrition, week, training or zones.
    var visuals: [String]? = nil
    /// 2–3 short athlete-voice follow-up suggestions under the latest answer.
    var followUps: [String]? = nil
    /// "food_draft": a sentence about food became entries to confirm (src/food-chat.js).
    var kind: String? = nil
    var draft: FoodDraft? = nil
    /// What the coach remembered, forgot or rewrote with this answer.
    var memoryChanges: MemoryChanges? = nil
    /// What the coach would forget or rewrite: nothing changes until "Zapomenout" or "Přepsat".
    var memoryProposals: MemoryChanges? = nil
    /// This week's messages to the coach after this answer (src/coach-allowance.js).
    var coachAllowance: CoachAllowance? = nil
    /// "Nenavrhuj mi kolo": the sport turned off in Sporty k navrhování (src/sport-choice.js).
    var sportChanges: SportChanges? = nil
    /// The coach's thinking steps for this answer (src/coach-steps.js), final states.
    var steps: [CoachStep]? = nil
    /// The live check of the answer (src/coach-checker.js): passed, rewritten, fallback or skipped.
    var check: Check? = nil
    /// The cards of the last answer that "potvrzuju" in this message confirmed
    /// (src/coach-chat-confirm.js), each with its draftId.
    var confirmedInChat: [CoachAction]? = nil
    /// "Vrať to" took back workouts the coach logged: their Apple Health copies go too.
    var removedWorkouts: [String]? = nil
    /// "Vrať to" took back a phone setting card (units, language, a notification):
    /// the app puts it back as after the card's Vrátit (src/entrypoint.js undoTokens).
    var undoneSettings: [CoachAction]? = nil
    /// "From last night's sleep and this morning's HRV" and "From memory: …"
    /// under the answer (src/coach-steps.js sourceLines); the live answer only.
    var sources: Sources? = nil
    /// The athlete's own data the question is about, drawn under the answer (src/coach-answer-cards.js).
    var cards: CoachAnswerCards? = nil

    struct Sources: Decodable, Equatable {
        let from: String?
        let memory: String?
    }

    struct Check: Decodable, Equatable {
        let status: String?
        let ms: Int?
    }

    struct SportChanges: Decodable, Equatable {
        let removed: [String]?

        /// "Nenavrhovat kolo, Zpět" under the answer.
        var chips: [CoachMemoryChip] { (removed ?? []).map { CoachMemoryChip(kind: .sportOff, text: $0) } }
    }

    struct MemoryChanges: Decodable, Equatable {
        let saved: String?
        /// Everything the coach saved with this answer (up to three); `saved` is the first.
        var saves: [Save]? = nil
        let forgotten: [String]?
        let updated: [Update]?

        struct Update: Decodable, Equatable {
            let from: String
            let to: String
        }

        struct Save: Decodable, Equatable {
            let text: String
            let group: String?
        }

        /// One line under the answer per change, each with "Zpět".
        var chips: [CoachMemoryChip] {
            let savedTexts = saves.map { $0.map(\.text) } ?? (saved.map { [$0] } ?? [])
            return savedTexts.map { CoachMemoryChip(kind: .saved, text: $0) }
                + (forgotten ?? []).map { CoachMemoryChip(kind: .forgotten, text: $0) }
                + (updated ?? []).map { CoachMemoryChip(kind: .updated, text: $0.to, from: $0.from) }
        }

        /// The same changes, each waiting under the answer for the athlete to confirm it.
        var proposals: [CoachMemoryChip] {
            chips.map { var chip = $0; chip.proposed = true; return chip }
        }
    }
}

/// "Zapamatováno", "Zapomenuto", "Upraveno" or "Nenavrhovat kolo" under an answer.
struct CoachMemoryChip: Identifiable, Equatable {
    /// sportOff: `text` is the sport (ride, run, swim, strength) turned off.
    enum Kind { case saved, forgotten, updated, sportOff }
    let id = UUID()
    let kind: Kind
    let text: String
    var from: String? = nil
    var undone = false
    /// Proposed by the coach: "Zapomenout" or "Přepsat" changes the memory, "Nechat" keeps it.
    var proposed = false
    var kept = false
    /// A memory from the card's quick changes says what it remembered.
    var showsText = false
}

/// What the coach read from "K obědu jsem měl kuře s rýží": the day and the
/// foods with the saved or looked-up product. Nothing is logged until "Zapsat".
struct FoodDraft: Decodable, Equatable {
    let date: String
    var items: [Item]

    struct Item: Decodable, Equatable {
        let name: String
        var brand: String? = nil
        var grams: Double
        var basis: String? = nil
        /// breakfast, snack_am, lunch, snack_pm, dinner or "" when not said.
        var meal: String? = nil
        var product: FoodProduct? = nil
        /// A portion product: how many portions the grams are by its serving size (src/food-chat.js).
        var portions: Double? = nil

        /// The amount first offered in the product's unit: a portion product counts portions.
        var startAmount: Double { product?.perPortion == true ? portions ?? 1 : grams }
    }
}

/// One thing the coach remembers (GET /app/api/athlete-state, src/athlete-state.js memoryList).
struct CoachMemory: Decodable, Equatable, Identifiable {
    /// The saved words, which edits and forgetting name.
    let text: String
    /// The same memory in the app's language when it was saved in the other one.
    var shown: String? = nil
    var display: String { shown ?? text }
    let since: String?
    let check: String?
    /// goals, training, health or life.
    var group: String? = nil
    /// "new" or "updated" for a week after the coach saved or rewrote it itself.
    var badge: String? = nil
    var id: String { text }
}

/// The groups of the memory list, in their order on the screen.
enum CoachMemoryGroup: String, CaseIterable, Identifiable {
    case goals, training, health, life
    var id: String { rawValue }
    var title: String {
        switch self {
        case .goals: return L10n.tr("Cíle")
        case .training: return L10n.tr("Trénink")
        case .health: return L10n.tr("Zdraví")
        case .life: return L10n.tr("Život")
        }
    }
}

/// The memory screen as the server keeps it: the memories, what no longer holds
/// (Past), the notes of the last days (Recent chats) and "Use memory".
struct CoachMemoryScreen: Decodable, Equatable {
    var memories: [CoachMemory] = []
    var pastMemories: [PastMemory] = []
    var recentChats: [RecentChatNote] = []
    var memoryOff = false

    struct PastMemory: Decodable, Equatable, Identifiable {
        let text: String
        var shown: String? = nil
        var display: String { shown ?? text }
        let since: String?
        let ended: String?
        var id: String { text }
    }

    struct RecentChatNote: Decodable, Equatable, Identifiable {
        let day: String
        let note: String
        var id: String { day }
    }

    enum CodingKeys: String, CodingKey { case memories, pastMemories, recentChats, memoryOff }
    init() {}
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        memories = try c.decodeIfPresent([CoachMemory].self, forKey: .memories) ?? []
        pastMemories = try c.decodeIfPresent([PastMemory].self, forKey: .pastMemories) ?? []
        recentChats = try c.decodeIfPresent([RecentChatNote].self, forKey: .recentChats) ?? []
        memoryOff = try c.decodeIfPresent(Bool.self, forKey: .memoryOff) ?? false
    }
}

/// A change the coach proposes; nothing happens until it is confirmed
/// (POST /app/api/assistant/action, src/coach-actions.js).
struct CoachAction: Decodable, Equatable, Identifiable {
    let type: String
    let reason: String?
    let draftId: Int?
    let date: String?
    let sport: String?
    let minutes: Double?
    let workoutName: String?
    let status: String?
    let fromExercise: String?
    let toExercise: String?
    let eventSnapshot: Snapshot?
    /// A confirmed card's Vrátit token, given again when the chat opens (audit K11).
    var undo: String? = nil
    /// activity_kcal: the done activity, its calories now and the new ones.
    var activityName: String? = nil
    /// gym_add: the sets and reps of the added exercise and where the plan puts it.
    var sets: Int? = nil
    var reps: String? = nil
    var position: Int? = nil
    var of: Int? = nil
    var fromKcal: Double? = nil
    var kcal: Double? = nil
    /// activity_merge: the second part; activity_time: the start now and the new one.
    var otherName: String? = nil
    /// other_event: the athlete's own sport (a Log workout type) and match or training.
    var otherType: String? = nil
    var eventKind: String? = nil
    /// pill_log, pill_clear: the pill of the pack on that day (12 of 21).
    var number: Int? = nil
    var fromTime: String? = nil
    var time: String? = nil
    /// food_delete, food_move, food_portion, fluid_add, fluid_delete (src/coach-food-cards.js): the
    /// food or drink by name, its meal now and the new one, the amount now and the new one.
    var foodName: String? = nil
    var fromMealName: String? = nil
    var toMealName: String? = nil
    var fromAmount: String? = nil
    var toAmount: String? = nil
    var ml: Double? = nil
    /// Ranní odpověď: today's new answer (fresh, normal, tired) and the one it replaces.
    var feeling: String? = nil
    var from: String? = nil
    /// Pocit z tréninku: RPE 1 to 10.
    var rpe: Double? = nil
    /// Zapsat váhu: the weight in kg and the last one logged before it.
    var kg: Double? = nil
    var lastKg: Double? = nil
    /// Zapsat do deníku: the Deník item's name and kind (yesno, amount, scale,
    /// time) and the answer: 1 or 0, the amount, 1 to 5; a time item's time is `time`.
    var journalName: String? = nil
    var itemType: String? = nil
    var amount: Double? = nil
    /// Zítra vstávání: tonight's bedtime with the new wake time (`time`), and the wake time before.
    var bedtime: String? = nil
    var fromWake: String? = nil
    /// Změnit typ aktivity: the new type (`otherType`) and the old one by name, and what the load does.
    var typeName: String? = nil
    var fromTypeName: String? = nil
    var loadText: String? = nil
    /// Ukončit plán: the plan's week of its weeks.
    var week: Int? = nil
    var weeks: Int? = nil
    /// Posunout závod: the race, its old date and how many weeks the race plan moves (+ later).
    var raceName: String? = nil
    var fromDate: String? = nil
    var planWeeks: Int? = nil
    /// Přidat do vybavení: the station and the place.
    var stationName: String? = nil
    var placeName: String? = nil
    /// Vypnout oznámení: the kind (Reminders) and its name.
    var notifyKind: String? = nil
    var notifyName: String? = nil
    /// Venku nebo uvnitř: indoor or outdoor, and before.
    var environment: String? = nil
    var fromEnvironment: String? = nil
    /// Změnit práh: its name, the new and the old value as text, and where it is sent.
    var thresholdName: String? = nil
    var thresholdValue: String? = nil
    var thresholdFrom: String? = nil
    var sentTo: String? = nil
    /// Nastavení aplikace: units_imperial, units_metric, language_en, language_cs
    /// or notify_on (with notifyKind), and its name.
    var setting: String? = nil
    var settingName: String? = nil

    /// The food and drink cards change Jídlo: it loads again after them.
    var changesFood: Bool { ["food_delete", "food_move", "food_portion", "fluid_add", "fluid_delete"].contains(type) }
    /// Zítra vstávání changes tonight's sleep: the iPhone's alarm and Spánek follow it.
    var changesSleep: Bool { type == "sleep_wake" }
    /// Cyklus on Health and its calendar load again (Začátek menstruace, the pill cards).
    var changesCycle: Bool { ["cycle_start", "pill_log", "pill_clear"].contains(type) }
    /// Vypnout oznámení: the app switches it on the phone (Reminders), and on again on Vrátit.
    var changesNotification: Bool { type == "notify_off" }
    /// workout: the session the server prepared for the card, a ride or run
    /// (POST /app/api/workouts/generate) or the gym exercises (/gym/generate).
    var preview: Preview? = nil
    /// plan: the multi-week plan the coach proposes, its race or start and
    /// what its card shows (src/coach-actions.js, coachPlanPreview).
    var planName: String? = nil
    var weeksCount: Int? = nil
    var raceDate: String? = nil
    var raceKm: Double? = nil
    var startDate: String? = nil
    var firstDay: String? = nil
    var trainingPlan: ProposedPlan? = nil

    struct ProposedPlan: Decodable, Equatable {
        struct Week: Decodable, Equatable {
            let week: Int
            let phase: String
            let minutes: Int
            var race: Bool? = nil
        }
        /// The running plan of the same kind that starting this one ends.
        struct Replaces: Decodable, Equatable {
            let name: String
            var week: Int? = nil
            var weeksCount: Int? = nil
            var started: Bool? = nil
        }
        let weeks: [Week]
        /// Training days, 0 = Monday; none for a gym plan.
        var days: [Int]? = nil
        var sessions: Int? = nil
        /// Minutes a usual week, the lightest and the longest.
        var minutes: [Int]? = nil
        var replaces: Replaces? = nil
    }

    /// workout: Kratší, Delší, Lehčí, Těžší and the days for Jiný den
    /// (src/coach-quick-change.js); `quickChange` is the last one made.
    var quick: Quick? = nil
    /// A swim card in open water (src/coach-actions.js): by time outside, with the safety line.
    var openWater: Bool? = nil
    var quickChange: String? = nil
    /// "Plan around your knee?" (type plan_around, S3): the sore part in
    /// words ("knee") and the sports that load it, which rest once confirmed.
    var label: String? = nil
    var sports: [String]? = nil

    struct Quick: Decodable, Equatable {
        let shorter: Bool
        let longer: Bool
        let easier: Bool
        let harder: Bool
        let day: Bool
        let days: [Day]

        struct Day: Decodable, Equatable, Hashable {
            let date: String
            let fits: Bool
        }
    }
    /// In a reopened chat (GET /app/api/assistant/chats/:id): the answer it came
    /// with and how it was decided (draft, confirmed, rejected, expired).
    var messageId: Int? = nil
    var draftStatus: String? = nil

    struct Preview: Decodable, Equatable {
        var workout: LibraryWorkout? = nil
        var plan: GymPreviewResponse.Plan? = nil
        /// The workout's own strain, 0 to 21 (src/app-training.js proposalStrain; older servers: nil).
        var strain: Double? = nil
    }

    struct Snapshot: Decodable, Equatable {
        let name: String?
        let date: String?
    }

    var id: String { draftId.map(String.init) ?? type + (date ?? "") + (reason ?? "") }

    /// "Přesunout „Dlouhý běh“ na sobotu 10. října".
    var title: String {
        let day = date.map { Fmt.weekdayShort($0) + " " + Fmt.dayMonth($0) } ?? ""
        let name = eventSnapshot?.name.map { L10n.f("„%@“", $0) } ?? L10n.tr("trénink")
        switch type {
        case "move": return L10n.f("Přesunout %@ na %@", name, day)
        case "rest": return L10n.f("Odstranit %@ (%@)", name, day)
        case "workout":
            let sportName = L10n.tr(["ride": "jízda", "run": "běh", "swim": "plavání", "gym": "posilovna"][sport ?? ""] ?? "trénink")
            return L10n.f("Naplánovat: %@", workoutName ?? sportName) + (minutes.map { ", " + Fmt.duration(Int($0)) } ?? "") + ", " + day
        case "plan": return L10n.f("Tréninkový plán: %@", planName ?? "")
        case "gym_swap": return L10n.f("V posilovně vyměnit %@ za %@", fromExercise ?? L10n.tr("cvik"), toExercise ?? L10n.tr("jiný"))
        case "gym_add": return L10n.f("V posilovně přidat %@", toExercise ?? L10n.tr("cvik"))
        case "gym_remove": return L10n.f("V posilovně odebrat %@", fromExercise ?? L10n.tr("cvik"))
        case "plan_around": return L10n.f("Plánovat s ohledem na bolest %@?", label ?? "")
        case "activity_delete": return L10n.tr("Smazat aktivitu")
        case "pill_log": return L10n.tr("Zapsat prášek")
        case "pill_clear": return L10n.tr("Zrušit záznam prášku")
        case "activity_merge": return L10n.tr("Sloučit 2 aktivity")
        case "activity_time": return L10n.tr("Upravit čas")
        case "food_delete": return L10n.tr("Smazat z jídla")
        case "food_move": return L10n.f("Přesunout do %@", toMealName ?? "")
        case "food_portion": return L10n.tr("Upravit porci")
        case "fluid_add": return L10n.tr("Zapsat pití")
        case "activity_log": return L10n.tr("Zapsat trénink")
        case "fluid_delete": return L10n.tr("Smazat z pití")
        case "feeling": return L10n.tr("Ranní odpověď")
        case "effort": return L10n.tr("Pocit z tréninku")
        case "weight": return L10n.tr("Zapsat váhu")
        case "journal": return L10n.tr("Zapsat do deníku")
        case "sleep_wake": return time.map { L10n.f("Zítra vstávání v %@", ClockText.format($0)) } ?? L10n.tr("Zítra vstávání")
        case "activity_type": return L10n.tr("Změnit typ aktivity")
        case "plan_stop": return L10n.tr("Ukončit plán")
        case "race_move": return L10n.tr("Posunout závod")
        case "equipment_add": return L10n.tr("Přidat do vybavení")
        case "notify_off": return L10n.tr("Vypnout oznámení")
        case "environment": return L10n.tr(environment == "indoor" ? "Uvnitř místo venku" : "Venku místo uvnitř")
        case "cycle_start": return L10n.tr("Začátek menstruace")
        case "threshold": return L10n.tr("Změnit práh")
        case "wahoo_send": return L10n.tr("Odeslat do Wahoo")
        case "app_setting": return settingName ?? L10n.tr("Nastavení")
        case "activity_kcal":
            let what = activityName.flatMap { $0.isEmpty ? nil : L10n.f("„%@“", $0) } ?? L10n.tr("aktivity")
            return L10n.f("Kalorie %@ (%@): %@ kcal", what, day, Fmt.int(kcal))
        case "other_event":
            return L10n.f(eventKind == "match" ? "%@: zápas" : "%@: trénink", otherName ?? otherType ?? "")
        case "week_sport":
            let title = ["ride": "Přidat kolo do týdenního plánu", "run": "Přidat běh do týdenního plánu", "gym": "Přidat posilovnu do týdenního plánu"][sport ?? ""]
            return title.map { L10n.tr($0) } ?? type
        case "week_sport_remove":
            let title = ["ride": "Odebrat kolo z týdenního plánu", "run": "Odebrat běh z týdenního plánu", "swim": "Odebrat plavání z týdenního plánu", "gym": "Odebrat posilovnu z týdenního plánu"][sport ?? ""]
            return title.map { L10n.tr($0) } ?? type
        case "sport_on":
            let title = ["ride": "Zase navrhovat kolo", "run": "Zase navrhovat běh", "swim": "Zase navrhovat plavání", "gym": "Zase navrhovat posilovnu"][sport ?? ""]
            return title.map { L10n.tr($0) } ?? type
        case "status":
            // Sick and Injured ask, so the card never reads as already decided (kouc-4).
            if status == "sick" { return L10n.tr("Nastavit stav Nemoc?") }
            if status == "injured" { return L10n.tr("Nastavit stav Zranění?") }
            let label = L10n.tr(["sick": "nemoc", "injured": "zranění", "on_break": "pauza", "active": "zpět v tréninku"][status ?? ""] ?? (status ?? ""))
            return L10n.f("Stav: %@", label)
        default: return type
        }
    }

    /// The line under the title of a change of a done activity:
    /// "Běh 07:02 + Běh 07:31", "Jízda 18:10, út 14. 10.", "Posilovna, 17:30 → 18:00".
    var detail: String? {
        let day = date.map { Fmt.weekdayShort($0) + " " + Fmt.dayMonth($0) }
        switch type {
        case "activity_delete": return [activityName, day].compactMap { $0 }.joined(separator: ", ")
        // "Jízda 60 min, út 20. 10., 18:00"
        case "activity_log": return [[activityName, minutes.map { Fmt.int($0) + " min" }].compactMap { $0 }.joined(separator: " "), day, time.map { ClockText.format($0) }].compactMap { $0 }.joined(separator: ", ")
        // "Káva s mlékem, Snídaně 07:40, 45 kcal"; the move and the portion show their rows.
        case "food_delete":
            let meal = [fromMealName, time.map { ClockText.format($0) }].compactMap { $0 }.joined(separator: " ")
            return [foodName, meal.isEmpty ? nil : meal, fromKcal.map { Fmt.int($0) + " kcal" }].compactMap { $0 }.joined(separator: ", ")
        case "food_move": return [foodName, fromKcal.map { Fmt.int($0) + " kcal" }].compactMap { $0 }.joined(separator: ", ")
        case "food_portion": return foodName
        case "fluid_add": return [foodName, ml.map { Units.volumeText($0) }].compactMap { $0 }.joined(separator: " ")
        // "Voda 500 ml, 13:05"
        case "fluid_delete": return [[foodName, ml.map { Units.volumeText($0) }].compactMap { $0 }.joined(separator: " "), time.map { ClockText.format($0) }].compactMap { $0 }.joined(separator: ", ")
        // "12. prášek, so 28. 11.".
        case "pill_log", "pill_clear": return [number.map { L10n.f("%@. prášek", String($0)) }, day].compactMap { $0 }.joined(separator: ", ")
        case "activity_merge": return [activityName, otherName].compactMap { $0 }.joined(separator: " + ")
        // "Unavený, místo Normál"
        case "feeling":
            let name = { (id: String?) in id.flatMap { ["fresh": "Svěží", "normal": "Normál", "tired": "Unavený"][$0] }.map { L10n.tr($0) } }
            return [name(feeling), name(from).map { L10n.f("místo %@", $0) }].compactMap { $0 }.joined(separator: ", ")
        // "Sweet spot 3×15, pá 27. 11., 17:30, 8 z 10"
        case "effort": return [activityName, day, time.map { ClockText.format($0) }, rpe.map { L10n.f("%d z 10", Int($0)) }].compactMap { $0 }.joined(separator: ", ")
        // "74,2 kg, minule 74,8 kg"
        case "weight": return [kg.map { Units.weightText($0) }, lastKg.map { L10n.f("minule %@", Units.weightText($0)) }].compactMap { $0 }.joined(separator: ", ")
        // "Alkohol 2, do 21:40", "Sauna Ano", "Nálada 4 z 5"
        case "journal":
            let value: String? = switch itemType {
            case "yesno": amount.map { L10n.tr($0 > 0 ? "Ano" : "Ne") }
            case "scale": amount.map { L10n.f("%d z 5", Int($0)) }
            case "time": time.map { ClockText.format($0) }
            default: amount.map { Fmt.decimal($0, digits: $0 == $0.rounded() ? 0 : 1) + (time.map { ", " + L10n.f("poslední %@", ClockText.format($0)) } ?? "") }
            }
            return [[journalName, value].compactMap { $0 }.joined(separator: " "), date.flatMap { $0 == AppModel.localDate(Date()) ? nil : L10n.tr("včera") }].compactMap { $0 }.joined(separator: ", ")
        // "Do postele 21:10, jen pro dnešní noc"
        case "sleep_wake": return [bedtime.map { L10n.f("Do postele %@", ClockText.format($0)) }, L10n.tr("jen pro dnešní noc")].compactMap { $0 }.joined(separator: ", ")
        // "Ranní běh 07:10, Chůze místo Běh, Už se nepočítá do běhu"
        case "activity_type": return [activityName, typeName.map { name in fromTypeName.map { L10n.f("%@ místo %@", name, $0) } ?? name }, loadText].compactMap { $0 }.joined(separator: ", ")
        // "Půlmaraton, týden 4 z 12"
        case "plan_stop": return [planName, week.flatMap { w in weeks.map { L10n.f("týden %d z %d", w, $0) } }].compactMap { $0 }.joined(separator: ", ")
        // "Půlmaraton, 3. 1. místo 20. 12., plán o 2 týdny později"
        case "race_move":
            let moved = [date, fromDate].compactMap { $0 }.map { Fmt.dayMonth($0) }
            let plan: String? = planName == nil ? nil : planWeeks.flatMap { $0 == 0 ? nil : L10n.f($0 > 0 ? "plán o %d týd. později" : "plán o %d týd. dřív", abs($0)) } ?? L10n.tr("plán se přepočítá")
            return [raceName.flatMap { $0.isEmpty ? nil : $0 }, moved.count == 2 ? L10n.f("%@ místo %@", moved[0], moved[1]) : nil, plan].compactMap { $0 }.joined(separator: ", ")
        // "Činkárna – sada jednoruček, Domov"
        case "equipment_add": return [stationName, placeName].compactMap { $0 }.joined(separator: ", ")
        // "Zapsat den, ostatní zůstanou zapnuté"
        case "notify_off": return [notifyName, L10n.tr("ostatní zůstanou zapnuté")].compactMap { $0 }.joined(separator: ", ")
        // "Long ride, pá 23. 10."
        case "environment": return [activityName, day].compactMap { $0 }.joined(separator: ", ")
        // "so 28. 11., Cyklus"
        case "cycle_start": return [day, L10n.tr("Cyklus")].compactMap { $0 }.joined(separator: ", ")
        // "FTP 272 W místo 265 W, pošle se do Intervals.icu, Wahoo"
        case "threshold":
            let value = [thresholdName, thresholdFrom.flatMap { $0.isEmpty ? nil : L10n.f("%@ místo %@", thresholdValue ?? "", $0) } ?? thresholdValue].compactMap { $0 }.joined(separator: " ")
            return [value, sentTo.flatMap { $0.isEmpty ? nil : L10n.f("pošle se do %@", $0) } ?? L10n.tr("jen v Aurinu")].joined(separator: ", ")
        case "wahoo_send": return [activityName, day].compactMap { $0 }.joined(separator: ", ")
        case "app_setting": return notifyName
        case "activity_time": return [activityName, [fromTime, time].compactMap { $0 }.joined(separator: " → ")].compactMap { $0 }.joined(separator: ", ")
        // A sport added to the week plan holds for that one week only.
        case "week_sport", "week_sport_remove": return day.map { $0 + ", " + L10n.tr("jen tento týden") }
        case "sport_on": return L10n.tr("Kouč i Týdenní plán ho budou nabízet jako dřív")
        case "other_event": return [day, minutes.map { planDuration(Int($0)) }, L10n.tr("jen tento týden")].compactMap { $0 }.joined(separator: ", ")
        // "3× 8–12, 5. cvik ze 6": the dose and the place the plan gives it.
        case "gym_add":
            let dose = sets.map { L10n.f("%d× %@", $0, reps ?? "") }
            let place = position.flatMap { p in of.map { L10n.f("%d. cvik z %d", p, $0) } }
            return [dose, place].compactMap { $0 }.joined(separator: ", ")
        default: return nil
        }
    }
}

/// One line of the NDJSON stream (src/assistant-stream.js).
enum AssistantEvent: Equatable {
    case progress(String)
    /// The whole answer so far (not a delta).
    case answer(String)
    /// The chat the answer will be saved in, before the model runs: after a
    /// lost connection the finished answer is loaded from it.
    case chat(Int)
    /// One thinking step, new or with its new state (src/coach-steps.js).
    case step(CoachStep)
    case done(AssistantResult)
}

/// What the coach does for one answer, written by the server from the
/// athlete's data, never by the model: "Comparing your HRV with your usual
/// range" with "This morning your HRV was 58 ms, …". `view` names the app's
/// own component its sheet shows (hrv), none for a text-only step.
struct CoachStep: Codable, Equatable, Identifiable, Hashable {
    let id: String
    let icon: String?
    let title: String
    let text: String?
    let status: String?
    let view: String?

    var running: Bool { status == "running" }

    /// The steps kept once the answer is done: the check only when it ran
    /// (passed or rewrote the answer), never one that failed or timed out.
    static func shown(_ steps: [CoachStep], check: String?) -> [CoachStep] {
        steps.filter { step in
            switch step.id {
            case "check": return check == "passed" || check == "rewritten"
            case "refine": return check == "rewritten"
            default: return true
            }
        }
    }

    /// One list with each step once, in the order it first came.
    static func merged(_ steps: [CoachStep], _ step: CoachStep) -> [CoachStep] {
        var out = steps
        if let i = out.firstIndex(where: { $0.id == step.id }) { out[i] = step } else { out.append(step) }
        return out
    }
}

struct ChatSummary: Decodable, Equatable, Identifiable {
    let id: Int
    let title: String?
    let updatedAt: String?
    let messages: Int?
}

/// One chat found by POST /app/api/assistant/chats/search (src/assistant-chats.js):
/// its newest message with the word, and a piece of text around it.
struct ChatSearchResult: Decodable, Equatable, Identifiable {
    let chatId: Int
    let title: String?
    let messageId: Int
    let role: String
    let createdAt: String?
    let snippet: String
    var id: Int { messageId }
}

struct ChatMessage: Decodable, Equatable, Identifiable {
    let role: String
    let content: String
    let createdAt: String?
    /// The server's id, which a proposal points to (CoachAction.messageId).
    var serverId: Int? = nil
    /// "up" or "down": the athlete's thumb under this answer.
    var rating: String? = nil
    var id: String { role + "|" + (createdAt ?? "") + "|" + String(content.prefix(40)) }

    enum CodingKeys: String, CodingKey { case role, content, createdAt, rating, serverId = "id" }
}

struct ChatDetail: Decodable, Equatable {
    let id: Int
    let title: String?
    let messages: [ChatMessage]
    /// The proposals made in this chat.
    var actions: [CoachAction]? = nil
    /// The chips of the server's question under the last coach message, until one is tapped (src/coach-questions.js).
    var question: Question? = nil
    /// The coach's own message from the rules (the week's summary, the race week) with its card under it.
    var card: Card? = nil
    /// A temporary chat: the phone keeps no copy of it (CoachChatCache).
    var ghost: Bool? = nil
    /// The Sunday message's proposal for next week, the latest one (src/coach-sunday-week.js).
    var weekDraft: WeekDraft? = nil

    struct Question: Decodable, Equatable {
        let messageId: Int
        let chips: [String]
    }

    struct Card: Decodable, Equatable {
        /// "week_summary" (key: the week's Monday) or "race_week" (key: the race's day).
        let kind: String
        let messageId: Int
        let key: String
    }
}

/// GET /app/api/coaches?date= (src/coach-engine.js), the coach's home.
struct CoachesSnapshot: Decodable, Equatable {
    let morningSummary: MorningSummary?
    let priorities: [String]?

    struct MorningSummary: Decodable, Equatable {
        let headline: String?
        let text: String?
        let recommendation: String?
    }
}

/// GET /app/api/coach/week-summary?start= (src/coach-week-summary.js): the
/// numbers of the coach's Sunday message, from the rules, against the week before.
struct WeekSummary: Decodable, Equatable {
    let start: String
    let end: String
    let headline: String?
    let workouts: Workouts
    let minutes: Minutes
    let sports: [Sport]?
    /// The load in words only, never the ratio (Petr 2026-11-16).
    let load: Load?
    let sleep: Sleep?
    /// "From your workouts and sleep this week".
    let from: String?
    /// What stood out, the coach's note and the next step (A2 mockup v2).
    var stoodOut: StoodOut? = nil
    /// "One focus for next week": three habits from the rules, and the one picked.
    var focusOptions: [FocusOption]? = nil
    var focusChosen: String? = nil

    struct FocusOption: Decodable, Equatable {
        let id: String
        let text: String
    }

    struct StoodOut: Decodable, Equatable {
        var wentWell: [Item]? = nil
        var missed: [Missed]? = nil
        var note: String? = nil
        var suggestion: Suggestion? = nil

        struct Item: Decodable, Equatable {
            let sport: String
            let title: String
            let detail: String?
        }

        struct Missed: Decodable, Equatable {
            let sport: String
            let title: String
            /// "Thursday, the second Thursday in four weeks".
            let pattern: String?
        }

        struct Suggestion: Decodable, Equatable {
            /// "swap_days" or "continue".
            let kind: String
            let question: String
            let actions: [Action]
            var fromWeekday: Int? = nil
            var toWeekday: Int? = nil

            struct Action: Decodable, Equatable {
                /// "swap", "keep" or "next_week".
                let id: String
                let label: String
            }
        }
    }

    struct Workouts: Decodable, Equatable {
        let done: Int
        let planned: Int
        let was: Was?

        struct Was: Decodable, Equatable {
            let done: Int
            let planned: Int
        }
    }

    struct Minutes: Decodable, Equatable {
        let total: Int
        let was: Int?
    }

    /// ride, run, swim or gym; km for the ones with a distance.
    struct Sport: Decodable, Equatable {
        let sport: String
        let done: Int
        let planned: Int
        let minutes: Int
        let km: Double?
    }

    struct Load: Decodable, Equatable {
        let text: String
    }

    struct Sleep: Decodable, Equatable {
        let text: String
        var averageMinutes: Double? = nil
        var usualMinutes: Double? = nil
    }
}

/// GET /app/api/coach/race-week (src/coach-race-week.js): the main race's last
/// six days, with the fuel and pacing cards behind the message's chips. From the
/// rules, no AI; null outside a run, ride or swim race's race week.
struct RaceWeek: Decodable, Equatable {
    let race: Race
    let text: String?
    /// "Fuel and drinks", then "Pacing plan" when there is one, in the app's language.
    let chips: [String]?
    let fuel: Fuel?
    let pacing: Pacing?

    struct Race: Decodable, Equatable {
        let name: String?
        let date: String?
        let sport: String
        let km: Double
        let daysLeft: Int?
        let estimate: String?
    }

    struct Fuel: Decodable, Equatable {
        let rows: [Row]
        let note: String?
        let from: String?

        struct Row: Decodable, Equatable {
            let title: String
            let text: String?
        }
    }

    struct Pacing: Decodable, Equatable {
        /// "Start easy, finish strong."
        let line: String?
        let segments: [Segment]
        /// A ride: the long climbs; a swim: how often to sight.
        let climb: String?
        let sight: String?
        let from: String?

        /// A run or ride by km with its pace or watts, a swim by metres with its pace.
        struct Segment: Decodable, Equatable {
            let fromKm: Double?
            let toKm: Double?
            let fromM: Double?
            let toM: Double?
            let paceText: String?
            let wattsText: String?
            let cue: String?
        }
    }
}

/// A workout the coach logged (activity_log, src/coach-manual-workout.js): what
/// the app writes to Apple Health, as after Zapsat trénink.
struct CoachLoggedWorkout: Decodable, Equatable {
    let activityKey: String?
    let type: String?
    let start: String?
    let sends: [SyncSend]?
}

/// POST /app/api/assistant/data-answer (src/coach-data-answers.js): the
/// question as the chat keeps it, the answer's card and where it was saved.
struct DataAnswer: Decodable, Equatable {
    let question: String?
    let card: Card?
    let chatId: Int?
    let messageId: Int?
    /// "failed" when the data did not load, with the sentence for it; nothing is saved then.
    var status: String? = nil
    var message: String? = nil

    var failure: String? { status == "failed" ? message : nil }

    struct Card: Decodable, Equatable {
        let intent: String
        var empty: Bool? = nil
        let value: String?
        let sentence: String
        let source: String?
        let open: Open?
        /// The "why" for the coach (AI) under the card.
        let why: String?
    }

    /// The screen it comes from: a route ("sleep", "weight") or a metric with its chart period.
    struct Open: Decodable, Equatable {
        var route: String? = nil
        var metric: String? = nil
        var period: String? = nil
    }
}

/// The proposal for next week in the coach chat (src/coach-sunday-week.js
/// formatWeekDraftResponse): nothing is in Training until it is confirmed.
struct WeekDraft: Decodable, Equatable {
    let draftId: Int
    let weekStart: String
    /// "draft", "confirming" (the server still writes it), "confirmed" or "undone".
    let status: String
    var saved: Bool { status == "confirmed" || status == "confirming" }
    let days: [Day]
    var chips: [Chip]? = nil
    /// The whole days the athlete ruled out ("Days I can't"), 0 = Monday.
    var cantDays: [Int]? = nil
    /// Saving replaced an earlier plan, which Undo brings back. Nil from an older server.
    var replaced: Bool? = nil

    struct Day: Decodable, Equatable {
        let date: String
        let dayShort: String
        let rest: Bool
        let sport: String?
        /// Every sport of the day, the main one first.
        var sports: [String]? = nil
        let title: String
        let minutes: Int
        var movedLabel: String? = nil
    }

    struct Chip: Decodable, Equatable {
        /// "lighter", "fewer_days" or "move_long".
        let id: String
        let label: String
    }

    var sessions: [Day] { days.filter { !$0.rest } }
    var minutes: Int { sessions.reduce(0) { $0 + $1.minutes } }
}

/// POST /app/api/coach/week-summary/proposal: the coach's own proposal for next
/// week (Pro, Sunday 19:00 to Monday noon); no week = the card stays with the summary.
struct WeekProposal: Decodable, Equatable {
    /// The chat it is in; nil until the summary's chat was opened.
    var chatId: Int? = nil
    var week: WeekDraft? = nil
    /// Another request is working it out right now.
    var pending: Bool? = nil
}

/// An answer of the week proposal's endpoints: the coach's reply and the week as it is now.
struct WeekDraftReply: Decodable, Equatable {
    var reply: String? = nil
    let week: WeekDraft?
    /// False: a written message that is not "I can't on ...", for the coach to answer.
    var understood: Bool? = nil
}

import Foundation

/// The sample day on the watch, for the App Store's and the website's
/// screenshots (ios-native.yml, "Screenshot the Apple Watch"): launched with
/// -demo, the watch draws the same Thursday as the iPhone's sample data
/// (Aurin/Data/DemoData.swift) on this week's Thursday and never asks the iPhone or
/// the server. -language en|cs picks the language (English without it);
/// -page training|food opens that page (training with -week scrolled to its week), -open sleep|hrv|restingHR|strain a
/// detail, -gym the gym session (with -rest, its rest), -face the watch face;
/// -state worse|waiting|learning|restday shows Today on a worse morning, before
/// last night comes and for a new athlete, and Training on a rest day;
/// -food water|drinks opens them, -poured with a glass just added, -goal <figure> [seconds]
/// the celebration of the water goal, still at that moment;
/// -ringing the alarm, -answer the coach's answer (with -open coach), -dimmed Always-On;
/// -race makes today a race day: a sprint duathlon (run 5 km, bike 20 km,
/// run 2.5 km) instead of the morning run and the gym, ready to open in Workout.
enum WatchDemo {
    static let on = ProcessInfo.processInfo.arguments.contains("-demo")

    static func value(_ name: String) -> String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard on, let at = arguments.firstIndex(of: name), at + 1 < arguments.count else { return nil }
        return arguments[at + 1]
    }

    static func flag(_ name: String) -> Bool { on && ProcessInfo.processInfo.arguments.contains(name) }

    /// Today is the duathlon's race day (-race): no gym, the race's legs instead.
    static var race: Bool { flag("-race") }
    /// Always-On on a picture: the simulator has none, and its own value
    /// comes back inside a navigation stack whatever the app sets over it.
    static var dimmed: Bool { flag("-dimmed") }

    /// Now, for the pages that ask what day it is: in the sample day, this
    /// week's Thursday at 10:09 (the iPhone's sample day is a Thursday, and the
    /// week then shows done days and planned days), otherwise the real time.
    static var now: Date { on ? sampleNow : Date() }

    private static let sampleNow: Date = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.firstWeekday = 2
        let monday = calendar.dateInterval(of: .weekOfYear, for: Date())?.start ?? Date()
        let thursday = calendar.date(byAdding: .day, value: 3, to: monday) ?? Date()
        return calendar.date(bySettingHour: 10, minute: 9, second: 0, of: thursday) ?? Date()
    }()

    private static var english: Bool { value("-language") != "cs" }
    private static func tr(_ czech: String, _ englishText: String) -> String { english ? englishText : czech }

    /// yyyy-MM-dd of the sample day moved by a number of days.
    private static func day(_ offset: Int) -> String {
        WatchStore.localDate(Calendar.current.date(byAdding: .day, value: offset, to: now) ?? now)
    }

    /// The last days of a series, oldest first, ending today.
    private static func series(_ values: [Double]) -> [WatchSnapshot.Day] {
        values.enumerated().map { WatchSnapshot.Day(date: day($0.offset - values.count + 1), value: $0.element) }
    }

    static var snapshot: WatchSnapshot {
        var s = sample
        switch value("-state") {
        case "worse":
            s.readiness = 52
            s.zone = "yellow"
            s.numbersLine = "steady"
            s.numbersOff = ["sleep", "hrv"]
            s.ready = now.addingTimeInterval(41 * 3600)
            s.sleep?.minutes = 320
            s.hrv?.value = 47
            s.restingHR?.value = 55
        case "waiting":
            s.readiness = nil
            s.zone = nil
            s.sleep?.minutes = nil
        case "learning":
            s.readiness = nil
            s.zone = nil
            s.learningDays = 5
            s.hrv?.low = nil
            s.hrv?.high = nil
        case "restday":
            s.week = s.week?.filter { $0.date != s.date }
        default: break
        }
        return s
    }

    private static var sample: WatchSnapshot {
        let rhr = (0..<29).map { [53.0, 50, 51, 52][$0 % 4] } + [48]
        let hrv = (0..<27).map { [55.0, 62, 60, 58, 56, 54, 61, 59, 57][$0 % 9] } + [62, 62, 64]
        return WatchSnapshot(
            date: day(0), updated: now, language: english ? "en" : "cs", readiness: 78, zone: "green", numbersLine: "hard",
            yesterday: 74, ready: now.addingTimeInterval(28 * 3600),
            plan: WatchSnapshot.Plan(name: "New York City Marathon", line: tr("týden 9 z 12, Rozvoj", "week 9 of 12, Build"), raceDate: day(24),
                                     weeks: Array(repeating: "done", count: 8) + ["now"] + Array(repeating: "next", count: 3), picture: "newyork"),
            headline: tr("Dobrý den na tvrdý trénink", "Good day for a hard workout"),
            summary: tr("Spánek 7 h 12 min, kousek pod potřebou. HRV je třetí den nad obvyklým rozmezím.",
                        "Sleep 7 h 12 min, a little under your need. HRV is above your usual range for the third day."),
            sleep: WatchSnapshot.Sleep(minutes: 432, need: 485, start: "23:33", end: "7:02", deep: 83, rem: 94, light: 255,
                                       nights: series([442, 455, 468, 411, 424, 437, 432]), timeline: night),
            restingHR: WatchSnapshot.Metric(value: 48, low: 49.5, high: 53.5, series: series(rhr)),
            hrv: WatchSnapshot.Metric(value: 64, low: 55, high: 61, series: series(hrv)),
            strain: WatchSnapshot.Strain(score: 8.4, low: 11.4, high: 14.4, training: 5.1, movement: 3.3, planned: 0,
                                         nextTitle: tr("Silový trénink", "Strength training"), nextTime: "17:30"),
            steps: 6420,
            week: week,
            food: WatchSnapshot.Food(kcal: 1380, target: 2650,
                                     carbs: WatchSnapshot.Macro(eaten: 177, target: 330),
                                     protein: WatchSnapshot.Macro(eaten: 84, target: 150),
                                     fat: WatchSnapshot.Macro(eaten: 36, target: 80),
                                     water: 1500, waterTarget: 2600,
                                     work: [.init(sport: "run", kcal: 200, planned: false), .init(sport: "strength", kcal: 150, planned: true)]),
            alarm: WatchSnapshot.Alarm(work: "07:15", weekend: "08:00", evening: day(0), wake: "07:15", wakeOnce: false,
                                       bedtime: "22:10", inBed: 545, sleep: 510),
            drinks: [WatchSnapshot.Drink(kind: "water", ml: 330, name: tr("Voda", "Water"), symbol: "drop.fill", factor: 1, picture: "water"),
                     WatchSnapshot.Drink(kind: "water", ml: 750, name: tr("Voda", "Water"), symbol: "drop.fill", factor: 1, picture: "water"),
                     WatchSnapshot.Drink(kind: "coffee", ml: 200, name: tr("Káva", "Coffee"), symbol: "mug.fill", factor: 0.9, picture: "coffee"),
                     WatchSnapshot.Drink(kind: "tea", ml: 250, name: tr("Zelený čaj", "Green tea"), symbol: "cup.and.saucer.fill", factor: 1, picture: "green-tea")],
            figure: "drop")
    }

    /// -goal drop 2.4: the figure's celebration 2.4 s in.
    @MainActor static let party: (party: WaterParty, at: Double)? = {
        let arguments = ProcessInfo.processInfo.arguments
        guard on, let at = arguments.firstIndex(of: "-goal"), at + 2 < arguments.count,
              let scene = GoalScene(rawValue: arguments[at + 1]), let seconds = Double(arguments[at + 2]) else { return nil }
        return (WaterParty(scene: scene, moves: true, ml: 2680, from: 0.9), seconds)
    }()

    /// The sample night's stages: 83 min deep, 94 REM, 255 light and 17 awake.
    private static var night: [WatchSnapshot.Sleep.Stage] {
        let parts: [(String, Double)] = [("LIGHT", 18), ("DEEP", 35), ("LIGHT", 30), ("REM", 12), ("AWAKE", 5), ("LIGHT", 35), ("DEEP", 28),
                                         ("LIGHT", 30), ("REM", 20), ("LIGHT", 40), ("DEEP", 20), ("LIGHT", 32), ("AWAKE", 6), ("REM", 30),
                                         ("LIGHT", 40), ("REM", 32), ("LIGHT", 30), ("AWAKE", 6)]
        var at = 0.0
        return parts.map { part in
            defer { at += part.1 }
            return WatchSnapshot.Sleep.Stage(type: part.0, from: at, to: at + part.1)
        }
    }

    /// The sample week around today: done before it, planned after it (only
    /// the days of this week show on the watch).
    private static var week: [WatchSnapshot.Session] {
        typealias S = WatchSnapshot.Session
        // The same week as the phone's sample calendar (DemoCalendar), yesterday first.
        let before: [(String, String, String, Int)] = [
            ("Běh 14 km", "Run 14 km", "run", 72),
            ("Sweet spot 3×12", "Sweet spot 3×12", "ride", 75),
            ("Posilovna, dolní tělo", "Gym, lower body", "strength", 60),
            ("Procházka", "Walk", "walk", 70),
            ("Dlouhý běh", "Long run", "run", 160),
            ("Lehká jízda Z2", "Easy ride Z2", "ride", 72)]
        let after: [(String, String, String, Int)] = [
            ("Lehká jízda Z2", "Easy ride Z2", "ride", 72),
            ("Dlouhý běh", "Long run", "run", 160),
            ("Procházka", "Walk", "walk", 70),
            ("Posilovna, dolní tělo", "Gym, lower body", "strength", 60),
            ("Sweet spot 3×12", "Sweet spot 3×12", "ride", 75),
            ("Běh 14 km", "Run 14 km", "run", 72)]
        var sessions = before.enumerated().reversed().map {
            S(date: day(-$0.offset - 1), time: nil, title: tr($0.element.0, $0.element.1), sport: $0.element.2, minutes: $0.element.3, done: true)
        }
        if race {
            sessions += raceLegs
        } else {
            sessions.append(S(date: day(0), time: "07:30", title: tr("Ranní běh", "Morning run"), sport: "run", minutes: 42, done: true))
            sessions.append(S(date: day(0), time: "17:30", title: tr("Silový trénink, celé tělo", "Strength, full body"), sport: "strength", minutes: 45, done: false))
        }
        // A walk is never planned (DemoCalendar drops planned walks).
        sessions += after.enumerated().filter { $0.element.2 != "walk" }.map {
            S(date: day($0.offset + 1), time: nil, title: tr($0.element.0, $0.element.1), sport: $0.element.2, minutes: $0.element.3, done: false)
        }
        return sessions
    }

    /// The race's legs (-race) as the server saves a training plan's race day:
    /// joined like a brick, each marked as a race leg, the distance last in its name.
    private static var raceLegs: [WatchSnapshot.Session] {
        let legs: [(id: String, time: String, czech: String, english: String, sport: String, minutes: Int)] = [
            ("demo-race-1", "10:30", "Duatlon: běh 5 km", "Duathlon: run 5 km", "run", 22),
            ("demo-race-2", "10:57", "Duatlon: kolo 20 km", "Duathlon: bike 20 km", "ride", 36),
            ("demo-race-3", "11:38", "Duatlon: běh 2,5 km", "Duathlon: run 2.5 km", "run", 12)]
        return legs.enumerated().map { index, leg in
            WatchSnapshot.Session(date: day(0), time: leg.time, title: tr(leg.czech, leg.english), sport: leg.sport, minutes: leg.minutes, done: false,
                                  eventId: leg.id, after: index > 0 ? legs[index - 1].id : nil,
                                  next: index + 1 < legs.count ? legs[index + 1].id : nil, race: true)
        }
    }

    /// Each race leg's plan, as the iPhone would send it: the race at its
    /// pace or watts, the second run held back for what came before.
    static func plan(_ eventId: String) -> WatchPlan? {
        typealias Step = WatchPlan.Step
        switch eventId {
        case "demo-race-1":
            return WatchPlan(name: tr("Duatlon: běh 5 km", "Duathlon: run 5 km"), minutes: 22,
                             steps: [Step(seconds: 1300, zone: 4, label: tr("Závod", "Race"), pace: 260)])
        case "demo-race-2":
            return WatchPlan(name: tr("Duatlon: kolo 20 km", "Duathlon: bike 20 km"), minutes: 36,
                             steps: [Step(seconds: 2160, zone: 4, label: tr("Závod", "Race"), wattsLow: 225, wattsHigh: 240)])
        case "demo-race-3":
            return WatchPlan(name: tr("Duatlon: běh 2,5 km", "Duathlon: run 2.5 km"), minutes: 12,
                             steps: [Step(seconds: 700, zone: 4, label: tr("Závod", "Race"), pace: 276)])
        default:
            return nil
        }
    }

    /// Today's gym (the iPhone's sample sheet, DemoData.gymJSON): the squat's
    /// warm-up and first set done, the second next.
    static var gym: WatchGym {
        typealias L = WatchGym.Lift
        func sets(_ first: Int, _ count: Int, _ kg: Double, _ reps: Int, _ planned: String, rest: Int, easyLegs: Bool = false) -> [L] {
            (0..<count).map { L(row: first + $0, number: String($0 + 1), warmup: false, drop: false, kg: kg, reps: reps,
                                plannedReps: planned, done: false, rest: rest,
                                intensity: easyLegs || $0 < count - 1 ? "M" : "H") }
        }
        var squat = [L(row: 7, number: "1", warmup: true, drop: false, kg: 40, reps: 8, plannedReps: "8", done: true, rest: 60)]
        squat += sets(8, 2, 80, 3, "3", rest: 150, easyLegs: true)
        squat[1].done = true
        // -superset: the squat and the bench press as superset A with last
        // time's numbers, the longest set screen (CI screenshot 4-gym-superset).
        let superset = flag("-superset")
        if superset { for i in squat.indices where !squat[i].warmup { squat[i].last = WatchGym.Last(kg: 77.5, reps: 3) } }
        var gym = WatchGym(
            date: day(0), title: tr("Celé tělo", "Full body"), minutes: 45, restExercises: 120,
            exercises: [
                WatchGym.Exercise(name: "Dřep", shown: tr("Dřep", "Squat"), lifts: squat, bar: 20, straightBar: true),
                WatchGym.Exercise(name: "Tlak na lavici", shown: tr("Tlak na lavici", "Bench press"), lifts: sets(10, 4, 62.5, 6, "6", rest: 90), bar: 20, straightBar: true),
                WatchGym.Exercise(name: "Přítahy", shown: tr("Přítahy", "Rows"), lifts: sets(14, 4, 50, 8, "8", rest: 90)),
                WatchGym.Exercise(name: "Tlaky s jednoručkami nad hlavu", shown: tr("Tlaky s jednoručkami nad hlavu", "Seated Dumbbell Shoulder Press"), lifts: sets(18, 3, 16, 10, "10", rest: 75)),
                WatchGym.Exercise(name: "Pallof Press", shown: "Pallof Press", lifts: sets(21, 3, 10, 10, "10", rest: 60))])
        if superset { gym.exercises[0].superset = "A"; gym.exercises[1].superset = "A" }
        // -done: every set done, one a rep short, the bench press a record (the summary).
        if flag("-done") {
            for e in gym.exercises.indices { for l in gym.exercises[e].lifts.indices { gym.exercises[e].lifts[l].done = true } }
            gym.exercises[1].lifts[3].kg = 65
            gym.exercises[1].record = WatchGym.Last(kg: 62.5, reps: 6)
            gym.exercises[2].lifts[3].reps = 7
        }
        if flag("-done") || flag("-cardio") || flag("-warmup") { gym.sheet = sheet(gym) }
        gym.zoneLows = [95, 120, 140, 155, 170]
        return gym
    }

    /// The day's sheet of the sample gym with a warm-up and an opening cardio of 10 min in zone 2.
    private static func sheet(_ gym: WatchGym) -> [[JSONValue]] {
        typealias Item = GymStretching.Item
        var sheet = GymDay(date: gym.date, values: [], cancelled: nil)
        sheet.ensureHeader(date: gym.date)
        let moves = [Item(id: "cat-cow", name: tr("Kočka a kráva", "Cat-cow"), seconds: 40, sides: false),
                     Item(id: "arm-circles", name: tr("Kroužení pažemi", "Arm circles"), seconds: 30, sides: true),
                     Item(id: "hip-circles", name: tr("Kroužení boky", "Hip circles"), seconds: 30, sides: true),
                     Item(id: "squat", name: tr("Dřep bez váhy", "Bodyweight squat"), seconds: 40, sides: false),
                     Item(id: "band", name: tr("Rozpažování s gumou", "Band pull-apart"), seconds: 40, sides: false)]
        if let data = try? JSONEncoder().encode(["warmup": GymStretching(minutes: 5, items: moves)]) {
            sheet.set(row: GymStretching.row, column: 0, "Rozcvička a protažení")
            sheet.set(row: GymStretching.row, column: 1, String(decoding: data, as: UTF8.self))
        }
        sheet.setDayParts(GymDayParts(order: GymDayPart.allCases, off: [.cardioEnd, .stretching],
                                      cardio: [GymDayPart.cardioStart.rawValue: GymDayParts.Choice(type: "exercise_bike", minutes: 10, target: 2)]))
        for e in gym.exercises {
            for lift in e.lifts {
                let kg = GymDay.kgText(lift.plannedKg ?? min(lift.kg ?? 0, e.lifts.compactMap(\.kg).min() ?? 0))
                sheet.values.append([lift.warmup ? "WARMUP" : "WORK", e.name, lift.number, kg, lift.plannedReps ?? "", "", "", "", "FALSE", "", "", "FALSE", "", "",
                                     lift.intensity ?? ""].map { JSONValue.string($0) })
            }
        }
        for lift in gym.exercises.flatMap(\.lifts) where lift.done {
            sheet.complete(row: lift.row, kg: GymDay.kgText(lift.kg ?? 0), reps: String(lift.reps ?? 0), rpe: "")
        }
        return sheet.values
    }
}

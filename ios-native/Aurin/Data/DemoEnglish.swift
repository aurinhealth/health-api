import Foundation

// The sample day in English: an English phone (and the website's screenshots) sees English
// names and sentences, not the Czech made-up data.
extension DemoData {
    /// A sample text in the app's language.
    static func local(_ text: String) -> String {
        L10n.isEnglish ? english[text].map(L10n.added) ?? text : text
    }

    static func decode<T: Decodable>(_ json: String) -> T {
        // swiftlint:disable:next force_try
        try! JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    /// The sample JSON with every whole Czech text value swapped for the app's language.
    static func inEnglish(_ json: String) -> String {
        english.keys.sorted { $0.count > $1.count }.reduce(json) { text, key in
            text.replacingOccurrences(of: "\"\(key)\"", with: "\"\(L10n.added(english[key] ?? key))\"")
        }
    }

    /// A sample screen, read once per language: Settings → Jazyk can change it while the app runs.
    static func sample<T>(_ name: String, make: () -> T) -> T {
        let key = name + "|" + L10n.language
        lock.lock()
        let kept = samples[key] as? T
        lock.unlock()
        if let kept { return kept }
        let value = make()
        lock.lock()
        samples[key] = value
        lock.unlock()
        return value
    }

    static func sample<T: Decodable>(_ name: String, _ json: @autoclosure () -> String) -> T {
        sample(name) { decode(L10n.isEnglish ? inEnglish(json()) : json()) }
    }

    private static let lock = NSLock()
    // Guarded by lock.
    nonisolated(unsafe) private static var samples: [String: Any] = [:]

    static let english: [String: String] = [
        // Today
        "Déšť na 80 %.": "80% chance of rain.",
        "Nejvýš 14°, déšť na 30 %.": "High of 14°, 30% chance of rain.",
        "Nejvýš 8°, déšť na 60 %.": "High of 8°, 60% chance of rain.",
        "Sucho, nejvýš 11°.": "Dry, high of 11°.",
        "Sucho, nejvýš 12°.": "Dry, high of 12°.",
        "Sucho, nejvýš 13°.": "Dry, high of 13°.",
        "Sucho, nejvýš 9°.": "Dry, high of 9°.",
        "Jak dnes začít": "How to start today",
        "Dnes odpočinek": "Rest today",
        "Když je ti špatně, trénink dnes vynech a odpočívej. Vrať se, až budeš zase fit.":
            "If you feel unwell, skip training today and rest. Come back when you're well again.",
        "Se zraněním dnes plán stojí. Pohyb jen takový, který nebolí, a s bolestí za lékařem.":
            "With an injury the plan waits today. Only movement that doesn't hurt, and see a doctor if it does.",
        "Máš pauzu od tréninku: plán stojí, dokud ji neukončíš.":
            "You're taking a break from training: the plan waits until you end it.",
        "Spánek 7 h 12 min, kousek pod potřebou. HRV je třetí den nad obvyklým rozmezím.":
            "Sleep 7 h 12 min, a little under your need. HRV is above your usual range for the third day.",
        "Spánek 7 h 38 min, kousek pod potřebou. HRV je pod obvyklým rozmezím a klidový tep nad ním.":
            "Sleep 7 h 38 min, a little under your need. HRV is below your usual range and resting heart rate above it.",
        "Tempo dnes vyměň za lehkou jízdu, ať se tělo dotáhne.":
            "Swap today's tempo for an easy ride while your body catches up.",
        "V číslech tě dnes nic nebrzdí.":
            "Nothing in your numbers holds you back today.",
        "Trénink je pozastavený kvůli tvému stavu.":
            "Training is paused because of your status.",
        "Horní polovinu těla dej naplno, u dřepů si nech 2 až 3 opakování v rezervě.":
            "Go all in on the upper body, keep 2 to 3 reps in reserve on the squats.",
        "Silový trénink": "Strength training",
        "45 min, celé tělo": "45 min, full body",
        "Do postele": "Bedtime",
        "Ranní běh": "Morning run",
        "Kolo, tempo": "Ride, tempo",
        "potřeba spánku 8 h 30 min": "sleep need 8 h 30 min",
        "Praha": "Prague",
        "Podle dostupné předpovědi.": "Based on the available forecast.",
        // Training
        "Posledních 7 dní bylo zhruba jako tvé obvyklé 4 týdny.": "The last 7 days were about as hard as your usual 4 weeks.",
        "Posledních 7 dní bylo lehčích než tvé obvyklé 4 týdny.": "The last 7 days were easier than your usual 4 weeks.",
        "obvyklá": "usual",
        "pod obvyklou": "below usual",
        "Silový trénink, celé tělo": "Strength, full body",
        "Proč dnes: vysoká připravenost a odpočatá horní polovina těla. Včera i dnes ráno byl běh, nohy proto mají jen 2 série dřepů a 2 až 3 opakování v rezervě.":
            "Why today: high readiness and a rested upper body. You ran yesterday and this morning, so legs get just 2 sets of squats with 2 to 3 reps in reserve.",
        "Dřep": "Squat",
        "Tlak na lavici": "Bench press",
        "Přítahy": "Rows",
        "Přítahy v předklonu": "Bent-over rows",
        "Rumunský mrtvý tah": "Romanian deadlift",
        "Výpady": "Lunges",
        "Tlaky s jednoručkami nad hlavu": "Seated Dumbbell Shoulder Press",
        "Ramena": "Shoulders",
        "Přední stehna": "Quads",
        "Hrudník": "Chest",
        "Záda": "Back",
        "Maraton New York": "New York Marathon",
        "Maraton pod 3:30": "Marathon under 3:30",
        "Základ": "Base",
        "Rozvoj": "Build",
        "Ladění": "Taper",
        "budování": "building",
        "Únava je nad kondicí, přesně jak má při budování být. Kondice roste.":
            "Fatigue is above fitness, just as it should be while building. Fitness is rising.",
        "Intervaly 4×8": "Intervals 4×8",
        "Lehká jízda Z2": "Easy ride Z2",
        "Dlouhý běh": "Long run",
        "Regenerace": "Recovery",
        "Lehké plavání": "Easy swim",
        "vyšší intenzita než plán": "harder than planned",
        "Posilovna, horní tělo": "Gym, upper body",
        "Posilovna, dolní tělo": "Gym, lower body",
        "Posilovna, celé tělo": "Gym, full body",
        "Běh 14 km": "Run 14 km",
        "Lehký běh": "Easy run",
        "Dlouhá jízda": "Long ride",
        "Chůze": "Walk",
        "Procházka": "Walk",
        // Gym
        "Celé tělo": "Full body",
        "Celé tělo  •  08. 10. 2026": "Full body  •  Oct 8, 2026",
        "Včera i dnes ráno byl běh: dřepy jen 2 série a 2 až 3 opakování nech v rezervě.":
            "You ran yesterday and this morning: just 2 sets of squats, keep 2 to 3 reps in reserve.",
        // Food
        "Tréninkový den: o 350 kcal víc. Zbývá 1 270 kcal, odpolední svačina kolem 360 kcal.":
            "Training day: 350 kcal more. 1,270 kcal left, an afternoon snack of about 360 kcal.",
        "Snídaně": "Breakfast",
        "Dopolední svačina": "Morning snack",
        "Oběd": "Lunch",
        "Odpolední svačina": "Afternoon snack",
        "Večeře": "Dinner",
        "Ovesná kaše s jogurtem": "Oatmeal with yogurt",
        "Losos s bramborem": "Salmon with potatoes",
        "Banán": "Banana",
        "Rýže s kuřecím masem": "Chicken with rice",
        "Řecký jogurt bílý": "Plain Greek yogurt",
        "1 porce": "1 serving",
        // Settings
        "Spánek a fáze": "Sleep and stages",
        "Aktivity": "Activities",
        "Hmotnost": "Weight",
        "Jídlo": "Food",
        "Tréninky a plán": "Workouts and plan",
        "Fitness / únava / forma": "Fitness / fatigue / form",
        "Prahy, zóny a váha": "Thresholds, zones and weight",
        "Spánek, HRV a klidový tep": "Sleep, HRV and resting heart rate"
    ]
}

import Foundation
import CoreGraphics

func formText(_ cs: String, _ en: String) -> String {
    L10n.isEnglish ? en : cs
}

enum FormMeasure: String, Codable, Sendable {
    case knee, trunk, arm, elbow
    var name: String {
        switch self {
        case .knee: return formText("Koleno", "Knee")
        case .trunk: return formText("Předklon", "Trunk lean")
        case .arm: return formText("Paže od trupu", "Upper arm to torso")
        case .elbow: return formText("Loket", "Elbow")
        }
    }
    var explanation: String {
        switch self {
        case .knee: return formText("Úhel mezi stehnem a holení. Čím víc koleno ohneš, tím menší číslo uvidíš. Hloubku dřepu porovnej i podle výšky kyčle vůči kolenu.", "The angle between thigh and shin gets smaller as you bend your knee. To compare depth, also check hip height relative to the knee.")
        case .trunk: return formText("Svislice a spojnice kyčle s ramenem ukazují náklon trupu. Nevidíme z něj prohnutí zad ani polohu pánve.", "The angle from vertical to the hip–shoulder line shows torso tilt. It cannot tell us how your spine curves or how your pelvis tilts.")
        case .arm: return formText("Úhel mezi trupem a paží roste, když vzdaluješ loket od těla.", "The angle between your torso and upper arm grows as your elbow moves away from your body.")
        case .elbow: return formText("Úhel mezi paží a předloktím. Když ruku narovnáváš, číslo roste.", "The angle between upper arm and forearm increases as your arm straightens.")
        }
    }
}

struct FormSegment: Sendable {
    let metric: FormMeasure
    let a: CGPoint
    let b: CGPoint
    let c: CGPoint
    let degrees: Int
}

struct FormTrace: Sendable {
    let frames: [FormFrame]
    let aspect: Double
    let exercise: FormExercise
    let left: Bool
    let measures: [FormMeasure]

    init(_ frames: [FormFrame], exercise: FormExercise, aspect: Double) {
        self.frames = frames
        self.exercise = exercise
        self.aspect = aspect
        let scaled = FormAnalysis.scaled(frames, aspect)
        let view = FormAnalysis.view(scaled)
        switch exercise {
        case .squat:
            func seen(_ joints: [FormJoint]) -> Int {
                frames.filter { frame in joints.allSatisfy { frame.points[$0] != nil } }.count
            }
            left = seen([.leftHip, .leftKnee, .leftAnkle]) >= seen([.rightHip, .rightKnee, .rightAnkle])
            measures = view == .side ? [.knee, .trunk] : []
        case .move(let m):
            left = FormMovement.workingSide(scaled, m) == .left
            switch m {
            case .machineSquat: measures = view == .side ? [.knee] : []
            case .hinge, .row, .crunch: measures = view == .side ? [.trunk] : []
            case .curl, .pushdown: measures = view == .side ? [.arm, .elbow] : []
            case .lateralRaise: measures = view == .front || view == .back ? [.arm] : []
            case .overheadExtension, .dumbbellPress: measures = view == .side ? [.elbow] : []
            case .pulldown, .countOnly: measures = []
            }
        }
    }

    /// Camera and writer share presentation timestamps. Never interpolate across a missing joint.
    func segments(at t: Double) -> [FormSegment] {
        guard t.isFinite, !frames.isEmpty, !measures.isEmpty else { return [] }
        var lo = 0, hi = frames.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if frames[mid].time < t { lo = mid + 1 } else { hi = mid }
        }
        let a = max(0, lo - 1), b = min(lo, frames.count - 1)
        let f = abs(frames[a].time - t) < abs(frames[b].time - t) ? frames[a] : frames[b]
        guard abs(f.time - t) <= 0.075 else { return [] }
        let p = f.points
        let shoulder = p[left ? .leftShoulder : .rightShoulder], hip = p[left ? .leftHip : .rightHip]
        let elbow = p[left ? .leftElbow : .rightElbow]
        func scaled(_ v: CGPoint) -> CGPoint { CGPoint(x: v.x * aspect, y: v.y) }
        return measures.compactMap { metric -> FormSegment? in
            let points: (CGPoint?, CGPoint?, CGPoint?)
            switch metric {
            case .knee: points = (hip, p[left ? .leftKnee : .rightKnee], p[left ? .leftAnkle : .rightAnkle])
            case .trunk: points = (hip.map { CGPoint(x: $0.x, y: $0.y + 0.18) }, hip, shoulder)
            case .arm: points = (hip, shoulder, elbow)
            case .elbow: points = (shoulder, elbow, p[left ? .leftWrist : .rightWrist])
            }
            guard let x = points.0, let y = points.1, let z = points.2,
                  FormAnalysis.distance(scaled(x), scaled(y)) > 0.02,
                  FormAnalysis.distance(scaled(y), scaled(z)) > 0.02 else { return nil }
            let angle = FormAnalysis.angle(scaled(x), scaled(y), scaled(z))
            return FormSegment(metric: metric, a: x, b: y, c: z, degrees: FormAnalysis.round5(angle))
        }
    }
}

struct FormReview: Identifiable, Sendable {
    var id: UUID { data.id }
    let trace: FormTrace
    let data: FormResultData
    let samples: [[FormSegment]]
    var exercise: FormExercise { data.exercise }
    var metric: FormMeasure? { trace.measures.first }
    var values: [Int?] { samples.map { row in row.first { $0.metric == metric }?.degrees } }

    init(data: FormResultData, frames: [FormFrame], aspect: Double) {
        let path = FormTrace(frames, exercise: data.exercise, aspect: aspect)
        trace = path
        self.data = data
        samples = data.reps.map { path.segments(at: $0.peak) }
    }

    struct Comparison {
        let first: Int
        let second: Int
        let typical: Int
        let similar: Int
        let measured: Int
    }

    // A repeatability cue, never a target angle. Only compare within the same set.
    static func compare(_ values: [Int?]) -> Comparison? {
        let visible = values.indices.filter { values[$0] != nil }
        let sorted = values.compactMap { $0 }.sorted()
        guard visible.count >= 4, visible.count * 2 >= values.count else { return nil }
        let center = (sorted[(sorted.count - 1)/2] + sorted[sorted.count/2]) / 2
        let distance = { (i: Int) in abs((values[i] ?? center) - center) }
        guard let first = visible.min(by: { distance($0) < distance($1) }),
              let last = visible.last else { return nil }
        let similar = visible.filter { distance($0) <= 10 }
        let other = visible.filter { $0 != first }.max { distance($0) < distance($1) } ?? last
        let second = similar.count == visible.count && first != last ? last : other
        return Comparison(first: first, second: second, typical: values[first] ?? center,
                          similar: similar.count, measured: visible.count)
    }

    var comparison: Comparison? { Self.compare(values) }
    var coverage: String {
        let count = data.reps.count
        guard count > 0 else { return formText("Opakování se nepodařilo rozpoznat. Zapiš sérii ručně.", "No reps detected. Log your set manually.") }
        guard let metric else { return formText("Počet opakování: \(count). Z tohoto záběru máme jen počet a tempo.", "Reps: \(count). Only count and timing are available for this recording.") }
        let n = values.compactMap { $0 }.count
        return formText("\(metric.name) · změřeno u \(n) z \(count) opakování", "\(metric.name) · measured in \(n) of \(count) reps")
    }

    var phases: (String, String) {
        switch exercise {
        case .squat, .move(.machineSquat), .move(.hinge), .move(.pushdown), .move(.pulldown):
            return (formText("Dolů", "Down"), formText("Nahoru", "Up"))
        case .move(.curl), .move(.lateralRaise), .move(.dumbbellPress), .move(.overheadExtension):
            return (formText("Nahoru", "Up"), formText("Dolů", "Down"))
        default: return (formText("Pohyb", "Move"), formText("Návrat", "Return"))
        }
    }

    func timing(_ rep: FormResultData.Rep) -> String {
        "\(phases.0) \(Fmt.decimal(rep.peak - rep.start, digits: 1)) s · \(phases.1) \(Fmt.decimal(rep.end - rep.peak, digits: 1)) s"
    }

    var focus: String {
        switch exercise {
        case .squat, .move(.machineSquat): return formText("Porovnej pokrčení kolena dole. Při stejné hloubce se ti budou série lépe srovnávat. Příště si vyber jeden dřep jako vzor a zkus zopakovat jeho hloubku.", "Compare knee bend at the bottom. Similar depth makes sets easier to compare. Pick one squat as a reference and try to match it next time.")
        case .move(.curl): return formText("Při zdvihu sleduj loket vůči rameni. Pohyb celé paže mění dráhu činky. Příště zkus udržet loket při zdvihu na stejném místě.", "Watch your elbow relative to your shoulder. Moving the whole arm changes the path of the weight. Try keeping your elbow in place on the next curl.")
        case .move(.pushdown): return formText("Dole porovnej polohu lokte vůči trupu. Pohyb celé paže mění dráhu madla. Příště zkus pohyb vést hlavně předloktím.", "Compare elbow position relative to your torso at the bottom. Moving your whole arm changes the handle path. Try moving mostly your forearm next time.")
        case .move(.lateralRaise): return formText("Porovnej výšku lokte vůči rameni nahoře. Stejná výška ti pomůže sledovat rozsah. Zkus příště končit ve stejné výšce.", "Compare elbow height relative to your shoulder at the top. A consistent finish makes range easier to track. Try matching that height next time.")
        default: return formText("Porovnej stejnou část pohybu na začátku a na konci série. Příště zkus zopakovat rozsah, který sis zvolil.", "Compare the same phase early and late in the set. Try to repeat your chosen range next time.")
        }
    }

    func notes(intentional: Bool) -> [String] {
        guard !data.reps.isEmpty else { return [coverage, L10n.tr(exercise.placement)] }
        guard let c = comparison, let metric else {
            return [coverage, formText("Pro srovnání potřebujeme alespoň čtyři čitelná opakování a vidět nejméně polovinu série.", "Comparison requires at least four measurable reps and coverage of at least half the set."), L10n.tr(exercise.placement)]
        }
        let same = formText("Podobný úhel u \(c.similar) z \(c.measured) měřitelných opakování.", "Similar angle in \(c.similar) of \(c.measured) measurable reps.")
        let next = intentional ? formText("Rozsah měníš záměrně. Porovnej jen opakování se stejným cílem.", "You varied your range on purpose. Compare only reps with the same goal.") : focus
        let proof = formText("Porovnej opakování \(c.first+1) a \(c.second+1). Příště porovnej i první a poslední.", "Compare reps \(c.first+1) and \(c.second+1). Next time check the first and last reps too.")
        return [coverage, same, next, proof, metric.explanation]
    }
}

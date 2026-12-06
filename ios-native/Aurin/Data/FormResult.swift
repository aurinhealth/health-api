import CoreGraphics
import Foundation

/// My form after a set: the reps of the free squat or another move in one shape
/// for the result screen, with its sentences. Czech texts; L10n gives English.
struct FormResultData: Identifiable, Sendable {
    let id = UUID()
    let exercise: FormExercise
    let video: URL
    let reps: [Rep]
    /// Only counted: the move, the view or a hidden joint.
    let countedOnly: Bool
    var view: FormView = .unknown

    struct Rep: Equatable, Sendable {
        var start: Double
        var peak: Double
        var end: Double
        /// nil: counted only, or not measurable in this rep.
        var ok: Bool?
        /// The angle behind the verdict, rounded to 5 degrees.
        var value: Int?
    }

    static func make(exercise: FormExercise, frames: [FormFrame], video: URL, aspect: Double) -> FormResultData {
        switch exercise {
        case .squat:
            let r = FormAnalysis.squat(frames, aspect: aspect)
            let side = r.view == .side
            let reps = r.reps.map { rep in
                Rep(start: rep.start, peak: rep.bottom, end: rep.end,
                    ok: side ? rep.depth.map { $0 != .above } : nil, value: side ? rep.kneeAngle : nil)
            }
            return FormResultData(exercise: exercise, video: video, reps: reps, countedOnly: !side, view: r.view)
        case .move(let m):
            let r = FormMovement.analyse(frames, move: m, aspect: aspect)
            let reps = r.reps.map { Rep(start: $0.start, peak: $0.peak, end: $0.end, ok: $0.ok, value: $0.value) }
            return FormResultData(exercise: exercise, video: video, reps: reps, countedOnly: r.countedOnly, view: r.view)
        }
    }

    var faults: Int { reps.filter { $0.ok == false }.count }
    var judged: Int { reps.filter { $0.ok != nil }.count }

    /// The first rep judged fine, 1-based, to point at.
    var bestRep: Int? { reps.firstIndex { $0.ok == true }.map { $0 + 1 } }

    /// The headline: the fault in how many reps, all fine, or only counted.
    /// A format with %d for the faults and %d for all reps where it has them.
    var headline: (format: String, faults: Int?, total: Int) {
        let n = reps.count
        if n == 0 { return ("Opakování jsem nenašel. Zkus to znovu, celý pohyb na kameře.", nil, 0) }
        if countedOnly || judged == 0 { return ("Napočítal jsem %d opakování. Z tohoto pohledu je jen počítám.", nil, n) }
        if faults == 0 { return ("Všech %d opakování vypadá stejně dobře.", nil, n) }
        return (fault, faults, n)
    }

    private var fault: String {
        switch exercise {
        case .squat: return "Stehno se nedostane do vodorovné polohy v %d z %d opakování."
        case .move(let m):
            switch m {
            case .machineSquat: return "Nejdeš tak hluboko jako jindy v %d z %d opakování."
            case .hinge: return "Předklon se mění nebo se nahoře nenarovnáš v %d z %d opakování."
            case .pushdown: return "Lokty ti nahoře utíkají dopředu v %d z %d opakování."
            case .overheadExtension: return "Nahoře nedopneš paže nebo dole zkrátíš pohyb v %d z %d opakování."
            case .lateralRaise: return "Paže nedojde do výšky ramen nebo se houpe trup v %d z %d opakování."
            case .pulldown: return "Zvedáš se ze sedačky v %d z %d opakování."
            case .row: return "Trup se ti hýbe v %d z %d opakování."
            case .crunch: return "Zkracuješ pohyb nebo posouváš boky v %d z %d opakování."
            case .dumbbellPress: return "Nahoře nedopneš paži nebo zkrátíš pohyb v %d z %d opakování."
            case .curl: return "Loket jde víc dopředu než jindy nebo se houpe trup v %d z %d opakování."
            case .countOnly: return "Napočítal jsem %d opakování. Z tohoto pohledu je jen počítám."
            }
        }
    }

    /// What to do in the next set: fixed texts (no AI), only when a rep was off.
    var cue: String? {
        guard faults > 0 else { return nil }
        switch exercise {
        case .squat: return "Příští sérii dřepni aspoň tak, ať je stehno vodorovně, nebo uber váhu."
        case .move(let m):
            switch m {
            case .machineSquat: return "Příští sérii drž stejnou hloubku v každém opakování."
            case .hinge: return "Příští sérii drž stejný předklon a nahoře se narovnej."
            case .pushdown: return "Příští sérii lokty u těla, nebo jdi o stupeň lehčí."
            case .overheadExtension: return "Příští sérii nahoře dopni paže a dole jdi stejně hluboko."
            case .lateralRaise: return "Příští sérii paže do výšky ramen a trup v klidu, nebo lehčí váha."
            case .pulldown: return "Příští sérii zůstaň sedět, nebo uber váhu."
            case .row: return "Příští sérii trup v klidu, táhni jen rukama."
            case .crunch: return "Příští sérii stejná hloubka a boky na místě."
            case .dumbbellPress: return "Příští sérii nahoře dopni paži a dole jdi stejně hluboko."
            case .curl: return "Příští sérii loket u těla a trup v klidu, nebo lehčí váha."
            case .countOnly: return nil
            }
        }
    }

    /// What was checked, for the line under the tempo.
    var checked: String {
        if countedOnly { return "Zkontrolováno: počet opakování a tempo." }
        switch exercise {
        case .squat: return "Zkontrolováno: hloubka dřepu a tempo."
        case .move(let m):
            switch m {
            case .machineSquat, .crunch: return "Zkontrolováno: hloubka a tempo."
            case .hinge, .row: return "Zkontrolováno: poloha trupu a tempo."
            case .pushdown: return "Zkontrolováno: poloha loktů a tempo."
            case .overheadExtension, .dumbbellPress: return "Zkontrolováno: propnutí paží, hloubka a tempo."
            case .lateralRaise: return "Zkontrolováno: výška paže, klid trupu a tempo."
            case .pulldown: return "Zkontrolováno: sed a tempo."
            case .curl: return "Zkontrolováno: poloha lokte, klid trupu a tempo."
            case .countOnly: return "Zkontrolováno: počet opakování a tempo."
            }
        }
    }

    /// The usual time to the working position and back, in seconds.
    var tempo: (toWork: Double, back: Double)? {
        guard !reps.isEmpty else { return nil }
        func median(_ xs: [Double]) -> Double { let s = xs.sorted(); return s[s.count / 2] }
        return (median(reps.map { $0.peak - $0.start }), median(reps.map { $0.end - $0.peak }))
    }

    var viewName: String {
        switch view {
        case .side: return "side"
        case .front: return "front"
        case .back: return "back"
        case .oblique: return "oblique"
        case .unknown: return "unknown"
        }
    }

    var onDeviceNote: String {
        let h = headline
        if let f = h.faults { return String(format: h.format, f, h.total) }
        if h.format.contains("%d") { return String(format: h.format, h.total) }
        return h.format
    }
}

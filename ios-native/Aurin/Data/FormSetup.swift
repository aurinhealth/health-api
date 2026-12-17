import CoreGraphics
import Foundation

// My form, before recording: where the phone goes for each exercise (from Petr's
// test videos; on the floor leaning back is fine, Petr 2026-12-10) and the three live checks of the camera screen. The camera opens
// straight away; it starts recording on its own 3 s after every check passes.

/// What My form films: the free squat (FormAnalysis) or one of the other moves (FormMovement).
enum FormExercise: Equatable, Sendable {
    case squat
    case move(FormMove)

    /// From the exercise's name in the catalogue (English); nil when My form can't judge it.
    static func of(_ name: String) -> FormExercise? {
        if let m = FormMove.of(name) { return .move(m) }
        let n = name.lowercased()
        let other = ["split", "jump", "sissy", "pistol", "goblet", "belt", "smith", "cossack"]
        if n.contains("squat"), !other.contains(where: { n.contains($0) }) { return .squat }
        return nil
    }

    /// One sentence on top of the camera: where the phone goes. Czech; L10n gives English.
    var placement: String {
        switch self {
        case .squat: return "Dřep: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím bok, koleno a kotník."
        case .move(let m):
            switch m {
            case .machineSquat: return "Dřep na stroji: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím bok a koleno."
            case .hinge: return "Rumunský mrtvý tah: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, bok a koleno."
            case .pushdown: return "Stahování na triceps: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, loket a zápěstí."
            case .overheadExtension: return "Tricepsy nad hlavou: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, loket a ruce i nahoře."
            case .lateralRaise: return "Upažování: zepředu nebo zezadu, telefon klidně na zemi opřený dozadu. Odstup, až uvidím boky, ramena a lokty."
            case .pulldown: return "Stahování kladky: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím ruce nahoře, bok a koleno."
            case .row: return "Přitahování: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, ruce a bok."
            case .crunch: return "Zkracovačky na kladce: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, bok a koleno."
            case .dumbbellPress: return "Tlak s jednoručkami: z boku lavice, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, loket a zápěstí."
            case .curl: return "Bicepsové zdvihy: z boku, telefon klidně na zemi opřený dozadu. Odstup, až uvidím rameno, loket, zápěstí a bok. Střídavé zdvihy zepředu, ty jen spočítám."
            case .countOnly: return "Z boku nebo šikmo zezadu, telefon klidně na zemi opřený dozadu. Odstup, až uvidím loket nebo bok."
            }
        }
    }

    /// The joints the judging needs, on one side of the body (either side will do).
    var joints: [(left: FormJoint, right: FormJoint)] {
        let sh = (FormJoint.leftShoulder, FormJoint.rightShoulder), el = (FormJoint.leftElbow, FormJoint.rightElbow)
        let wr = (FormJoint.leftWrist, FormJoint.rightWrist), hip = (FormJoint.leftHip, FormJoint.rightHip)
        let kn = (FormJoint.leftKnee, FormJoint.rightKnee), an = (FormJoint.leftAnkle, FormJoint.rightAnkle)
        switch self {
        case .squat: return [hip, kn, an]
        case .move(let m):
            switch m {
            case .machineSquat: return [hip, kn]
            case .hinge, .crunch: return [sh, hip, kn]
            case .pushdown, .overheadExtension, .dumbbellPress: return [sh, el, wr]
            case .lateralRaise: return [hip, sh, el]
            case .pulldown: return [sh, wr, hip, kn]
            case .row: return [sh, wr, hip]
            case .curl: return [sh, el, wr, hip]
            case .countOnly: return [sh, el]
            }
        }
    }

    /// The name of the joints check, e.g. "Hip and knee".
    var jointsLabel: String {
        switch self {
        case .squat: return "Bok a koleno"
        case .move(let m):
            switch m {
            case .machineSquat: return "Bok a koleno"
            case .hinge, .crunch: return "Rameno a bok"
            case .pushdown, .overheadExtension, .dumbbellPress, .countOnly: return "Loket a zápěstí"
            case .lateralRaise: return "Rameno a loket"
            case .curl: return "Loket a bok"
            case .pulldown, .row: return "Ruce a bok"
            }
        }
    }

    /// Read from the side only (nil: any view will do).
    var wantsSide: Bool {
        switch self {
        case .squat: return true
        case .move(let m): return m.needsSide
        }
    }
}

/// The three checks shown on the camera's bottom card.
struct FormSetupCheck: Equatable, Sendable {
    var level: Bool
    var joints: Bool
    /// nil when the exercise accepts any view.
    var side: Bool?
    /// One sentence on what to change; nil when all is set.
    var fix: String?

    var allSet: Bool { level && joints && side != false }

    /// A phone tilted up to this many degrees still counts as level.
    static let levelTolerance = 5.0
    /// The judged joints must be seen in this share of the last second.
    static let seenShare = 0.8

    /// `frames`: about the last second, points in Vision's space (0-1, y up);
    /// `tilt`: the phone's roll from upright in degrees (CoreMotion).
    /// `aspect`: the video's width over height, so the view is measured the way the analysis measures it.
    static func of(_ frames: [FormFrame], tilt: Double, exercise: FormExercise, aspect: Double = 1) -> FormSetupCheck {
        let level = abs(tilt) <= levelTolerance
        let seen = frames.filter { f in
            exercise.joints.allSatisfy { f.points[$0.left] != nil } || exercise.joints.allSatisfy { f.points[$0.right] != nil }
        }.count
        let body = frames.contains { !$0.points.isEmpty }
        let joints = !frames.isEmpty && Double(seen) >= seenShare * Double(frames.count)
        let view = FormAnalysis.view(FormAnalysis.scaled(frames, aspect))
        // The squat is judged from a true side view only; an oblique one gives no reps (FormAnalysis.squat).
        let side: Bool? = switch exercise {
        case .squat: view == .side
        case .move: exercise.wantsSide ? (view == .side || view == .oblique) : nil
        }

        let fix: String?
        if !level {
            fix = "Narovnej telefon, ať stojí rovně."
        } else if !body {
            fix = "Nevidím tě. Postav se tam, kde budeš cvičit."
        } else if !joints {
            fix = "Nevidím celý pohyb. Dej telefon o krok dál."
        } else if side == false {
            fix = "Natoč telefon tak, ať tě vidí z boku."
        } else {
            fix = nil
        }
        return FormSetupCheck(level: level, joints: joints, side: side, fix: fix)
    }
}

import Foundation

/// One scene per drink figure, and when its words show.
enum GoalScene: String, CaseIterable {
    case bottle, whale, aquarium, flower, drop, glass, octopus, line

    /// In seconds.
    var length: Double {
        switch self {
        case .bottle: return GoalBottle.length
        case .whale: return GoalWhale.length
        case .aquarium: return GoalAquarium.length
        case .flower: return GoalFlower.length
        case .drop: return GoalDrop.length
        case .glass: return GoalLemonade.length
        case .octopus: return GoalOctopus.length
        case .line: return GoalBarLine.length
        }
    }

    func draw(_ pen: GoalPen, _ stage: GoalStage, _ t: Double) {
        pen.save()
        switch self {
        case .bottle: GoalBottle.draw(pen, stage, t)
        case .whale: GoalWhale.draw(pen, stage, t)
        case .aquarium: GoalAquarium.draw(pen, stage, t)
        case .flower: GoalFlower.draw(pen, stage, t)
        case .drop: GoalDrop.draw(pen, stage, t)
        case .glass: GoalLemonade.draw(pen, stage, t)
        case .octopus: GoalOctopus.draw(pen, stage, t)
        case .line: GoalBarLine.draw(pen, stage, t)
        }
        pen.restore()
    }

    /// How visible the amount and "Water goal reached" are.
    func words(_ t: Double) -> Double {
        switch self {
        case .octopus:
            let own = GoalOctopus.clock(t)
            return ramp(1.55, 1.68, own) * (1 - ramp(2.76, 2.85, own))
        case .drop: return ramp(2.04, 2.12, t) * (1 - ramp(3.13, 3.23, t))
        case .flower: return ramp(1.94, 2.06, t) * (1 - ramp(3.08, 3.18, t))
        case .whale: return ramp(0.828, 0.945, t) * (1 - ramp(2.022, 2.132, t))
        case .line: return ramp(0.245, 0.39, t) * (1 - ramp(1.59, 1.83, t))
        case .bottle, .aquarium, .glass: return ramp(0.79, 0.92, t) * (1 - ramp(2.11, 2.24, t))
        }
    }

    /// How visible Undo is; it can be tapped all along.
    func undo(_ t: Double) -> Double {
        switch self {
        case .whale: return ramp(0.14, 0.20, t) * (1 - ramp(2.314, 2.392, t))
        case .octopus:
            let own = GoalOctopus.clock(t)
            return ramp(0.02, 0.12, own) * (1 - ramp(3.04, 3.18, own))
        case .drop, .flower: return ramp(0.02, 0.12, t) * (1 - ramp(3.42, 3.58, t))
        case .line: return 0
        case .bottle, .aquarium, .glass: return ramp(0.02, 0.12, t) * (1 - ramp(2.61, 2.77, t))
        }
    }

    /// The screen under the scene cannot be seen, so a tap must not reach it.
    func covers(_ t: Double) -> Bool { self != .line && t > 0.3 && t < length - 0.35 }
}

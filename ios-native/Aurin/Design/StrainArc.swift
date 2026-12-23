import Foundation

/// The geometry of the Strain card's arc (approved screen `strain`): 0 to 21
/// over 150 degrees, drawn in a box of 354 × 283 and scaled to the card's
/// width, and where its labels fit without covering the arc or each other.
struct StrainArc {
    static let box = CGSize(width: 354, height: 283)
    static let scale = 21.0
    private static let sweep = 150.0

    let width: CGFloat

    /// Points on the screen for one point of the concept's box.
    var unit: CGFloat { width / Self.box.width }
    var height: CGFloat { Self.box.height * unit }
    var center: CGPoint { CGPoint(x: 177 * unit, y: 211 * unit) }
    var radius: CGFloat { 151 * unit }
    var thickness: CGFloat { 9 * unit }
    /// The radius of the sun and of the planned circle.
    var marker: CGFloat { 9 * unit }

    /// The angle of a value from the top of the arc, in radians; to the right is positive.
    static func angle(_ value: Double) -> Double {
        (min(max(value, 0), scale) / scale - 0.5) * sweep * .pi / 180
    }

    func point(_ value: Double, offset: CGFloat = 0) -> CGPoint {
        let a = Self.angle(value)
        return CGPoint(x: center.x + (radius + offset) * CGFloat(sin(a)), y: center.y - (radius + offset) * CGFloat(cos(a)))
    }

    // MARK: Labels

    struct PlanLabel: Equatable {
        let frame: CGRect
        /// The thin line from the planned circle to a label beside it.
        var leader: [CGPoint] = []
    }

    /// "Target 10.3–13.3" over the middle of the target, inside the card and above the arc.
    func targetLabel(_ size: CGSize, target: ClosedRange<Double>) -> CGRect {
        let p = point((target.lowerBound + target.upperBound) / 2)
        let x = min(max(p.x - size.width / 2, margin), width - margin - size.width)
        let bottom = min(p.y - 22 * unit, top(from: x, to: x + size.width) - 3 * unit)
        return CGRect(x: x, y: max(bottom - size.height, 0), width: size.width, height: size.height)
    }

    /// Both labels: where the plan's has no room, the target's makes some by
    /// moving a little up or aside. Without any the target keeps its place.
    func labels(target: (size: CGSize, range: ClosedRange<Double>)?, plan: (size: CGSize, estimate: Double)?, score: Double) -> (target: CGRect?, plan: PlanLabel?) {
        let over = target.map { targetLabel($0.size, target: $0.range) }
        guard let plan else { return (over, nil) }
        guard let over else { return (nil, planLabel(plan.size, estimate: plan.estimate, score: score, target: nil)) }
        for aside in [0, 16, -16, 32, -32, 48, -48] {
            for up in [0, 8, 16] {
                let moved = over.offsetBy(dx: CGFloat(aside) * unit, dy: -CGFloat(up) * unit)
                guard moved.minX >= margin, moved.maxX <= width - margin, moved.minY >= 4 * unit || up == 0,
                      moved.maxY <= top(from: moved.minX, to: moved.maxX) - 3 * unit else { continue }
                if let beside = planLabel(plan.size, estimate: plan.estimate, score: score, target: moved) { return (moved, beside) }
            }
        }
        return (over, nil)
    }

    /// "Gym 12.4" beside the planned circle as in the concept, on the other
    /// side or above it when that is taken; nil when it fits nowhere (large
    /// text, the ends of the scale): the card then says it under the picture.
    func planLabel(_ size: CGSize, estimate: Double, score: Double, target: CGRect?) -> PlanLabel? {
        let p = point(estimate), sun = point(score)
        let reach = marker + 4 * unit
        let taken = [target?.insetBy(dx: -4 * unit, dy: -2 * unit),
                     CGRect(x: sun.x - reach, y: sun.y - reach, width: 2 * reach, height: 2 * reach)].compactMap { $0 }
        func free(_ r: CGRect) -> Bool {
            r.minX >= margin && r.maxX <= width - margin && r.minY >= 0 && !taken.contains { $0.intersects(r) }
        }
        let sides: [CGFloat] = estimate >= Self.scale / 2 ? [1, -1] : [-1, 1]
        for (side, gap) in sides.flatMap({ side in [CGFloat(40), 31].map { (side, $0) } }) {
            let near = p.x + side * gap * unit
            let x = side > 0 ? near : near - size.width
            let bottom = min(p.y, top(from: x, to: x + size.width) - 2 * unit)
            let frame = CGRect(x: x, y: bottom - size.height, width: size.width, height: size.height)
            // Far above its circle the label would belong to nothing.
            guard p.y - bottom < 14 * unit, free(frame) else { continue }
            return PlanLabel(frame: frame, leader: [CGPoint(x: p.x + side * (marker + 3 * unit), y: p.y - 3 * unit),
                                                    CGPoint(x: p.x + side * 22 * unit, y: frame.midY),
                                                    CGPoint(x: p.x + side * (gap - 5) * unit, y: frame.midY)])
        }
        for step in 0...8 {
            for side in step == 0 ? [CGFloat(0)] : sides {
                let x = min(max(p.x - size.width / 2 + side * CGFloat(step) / 16 * size.width, margin), width - margin - size.width)
                let bottom = min(p.y - marker - 4 * unit, top(from: x, to: x + size.width) - 3 * unit)
                let frame = CGRect(x: x, y: bottom - size.height, width: size.width, height: size.height)
                if p.y - bottom < 40 * unit, free(frame) { return PlanLabel(frame: frame) }
            }
        }
        return nil
    }

    private var margin: CGFloat { 8 * unit }

    /// The highest point of the arc's outer edge between two x positions.
    private func top(from x0: CGFloat, to x1: CGFloat) -> CGFloat {
        let outer = radius + thickness / 2
        let x = min(max(center.x, x0), x1) - center.x
        return abs(x) >= outer ? .greatestFiniteMagnitude : center.y - (outer * outer - x * x).squareRoot()
    }
}

import CoreGraphics
import Foundation

// My form for the gym moves other than the free squat (FormAnalysis.swift): reps,
// tempo and one verdict per rep, from the body points of one set. The rules come
// from Petr's 20 test sets of 2026-11-27 and 2026-11-29 (Python prototype, videos
// outside the repo). Each move is judged against the set itself (how far the
// elbows travel, the trunk against its usual position), never one absolute angle,
// because a slight lean or a tilted phone shifts every angle. Moves the camera
// can't judge reliably are counted only.

/// What a gym exercise is judged on; nil for an exercise My form doesn't know.
enum FormMove: String, Equatable, Sendable {
    /// Pendulum or hack squat: same depth as the rest of the set.
    case machineSquat
    /// Romanian deadlift: the same hinge every rep, upright at the top.
    case hinge
    /// Triceps pushdown: elbows stay at the sides at the top.
    case pushdown
    /// Overhead triceps extension: arms straight at the top, the same stretch at the bottom.
    case overheadExtension
    /// Lateral raise: arm up to shoulder height, trunk not swinging.
    case lateralRaise
    /// Lat pulldown: you stay seated.
    case pulldown
    /// Seated cable row and face pull: the trunk stays still.
    case row
    /// Cable crunch: the same depth every rep, hips over the feet.
    case crunch
    /// Dumbbell bench press: the same depth, arm straight at the top.
    case dumbbellPress
    /// Biceps curl, one arm, both or alternating: the elbow stays at the side, the trunk still.
    case curl
    /// The machine or a plate hides the joints: reps and tempo only.
    case countOnly

    /// From the exercise's name in the catalogue (English). The free squat stays
    /// with FormAnalysis.squat, so it is nil here.
    static func of(_ name: String) -> FormMove? {
        let n = name.lowercased()
        func has(_ words: String...) -> Bool { words.contains { n.contains($0) } }
        if has("pendulum", "hack squat") { return .machineSquat }
        if has("romanian deadlift", "stiff-leg", "stiff leg") { return .hinge }
        if has("pushdown", "push-down", "pressdown") || (has("tricep") && has("extension") && !has("overhead")) { return .pushdown }
        if has("overhead") && has("tricep", "extension") { return .overheadExtension }
        // Not these: a side plank raise lies on the floor, a straight-arm or kneeling
        // pulldown has no seat to stay on.
        if has("lateral raise"), !has("plank") { return .lateralRaise }
        if has("pulldown", "pull-down"), !has("straight", "kneeling") { return .pulldown }
        if has("dumbbell row", "db row", "arm row") || (has("one-arm", "single-arm") && has("row")) { return .countOnly }
        if has("face pull", "cable row", "seated row", "low row", "rowing machine") { return .row }
        if has("cable crunch", "kneeling crunch") { return .crunch }
        if has("curl"), !has("leg", "hamstring", "wrist", "nordic", "drag") { return .curl }
        if (has("dumbbell") || n.hasPrefix("db ") || n.contains(" db ")) && has("bench press", "incline press") { return .dumbbellPress }
        if has("chest press", "chest flat press", "hip thrust", "leg press", "shoulder press", "pec deck") { return .countOnly }
        return nil
    }

    /// Moves read from the side only: from the front or the back the joint that
    /// matters moves towards the camera, so they are counted only.
    var needsSide: Bool {
        switch self {
        case .machineSquat, .hinge, .pushdown, .row, .crunch, .pulldown, .curl: return true
        default: return false
        }
    }

    /// Moves judged against the set's usual rep (the usual depth, trunk or elbow), so a
    /// set too short to have a usual rep is only counted.
    var againstTheSet: Bool {
        switch self {
        case .machineSquat, .hinge, .row, .crunch, .pulldown, .curl: return true
        default: return false
        }
    }
}

struct FormMoveRep: Equatable, Sendable {
    /// Leaving the start position, the working position, back at the start.
    var start: Double
    var peak: Double
    var end: Double
    var toWork: Double { peak - start }
    var back: Double { end - peak }
    /// nil: counted only.
    var ok: Bool?
    /// The number behind the verdict, rounded to 5 (degrees), for Details.
    var value: Int?
}

struct FormMoveResult: Equatable, Sendable {
    var move: FormMove
    var view: FormView
    /// True when the reps are only counted (the move, the view or a hidden joint).
    var countedOnly: Bool
    var reps: [FormMoveRep]
}

enum FormMovement {
    /// A peak counts when its prominence reaches this share of the set's 80th percentile.
    static let peakShare = 0.4
    /// Peaks closer than this (seconds) are one rep.
    static let minGap = 1.0
    /// Reps further apart than this many times the usual gap belong to setup, not the set.
    static let setGap = 2.5
    /// A pause up to this long (seconds) mid-set is still the set (rest-pause, slow reps).
    static let setPause = 12.0
    /// A movement starts and ends within this share of its range from the start position.
    static let band = 0.1
    /// A rep's peak lies within this share of the usual prominence from the usual peak height.
    static let levelShare = 0.5
    /// A last rep held this many times longer than usual is getting out of the machine.
    static let edgePause = 1.6
    /// A first or last rep this much sooner than the usual gap is getting the weight into place.
    static let edgeRush = 0.6
    /// A first or last rep this many times further than the usual gap is setting up or racking.
    static let edgeLate = 1.8
    /// Curl: the upper arm may turn this far (degrees) at most; beyond it the shoulder lifts the weight.
    static let curlSwing = 60.0
    /// Curl: a rep may turn the upper arm this much more than the set's usual.
    static let curlExtra = 15.0
    /// Curl: the trunk may move this much (degrees) during a rep before it's swinging.
    static let curlSway = 10.0
    /// The hip moving this many thigh lengths from its place in the set is getting up, not a rep.
    static let leaves = 0.5
    /// A rule against the set's usual rep needs this many reps; fewer are only counted.
    static let usualNeeds = 4

    static func analyse(_ frames: [FormFrame], move: FormMove, aspect: Double = 1) -> FormMoveResult {
        let frames = aspect == 1 ? frames : frames.map { f in
            FormFrame(time: f.time, points: f.points.mapValues { CGPoint(x: $0.x * aspect, y: $0.y) })
        }
        let view = FormAnalysis.view(frames)
        let side = workingSide(frames, move)
        let curve = frames.map { signal($0, move, side) }
        let raw = fill(curve)
        guard raw.count > 10, let fps = framesPerSecond(frames) else {
            return FormMoveResult(move: move, view: view, countedOnly: true, reps: [])
        }
        let smooth = movingAverage(raw, 3)
        let filtered = medianFilter(raw, 7)
        let peaks = theSet(findPeaks(smooth, distance: max(1, Int(minGap * fps))), y: smooth, times: frames.map(\.time),
                           holdsLast: move != .overheadExtension)
        var found: [(start: Int, peak: Int, end: Int)] = []
        for (k, p) in peaks.enumerated() {
            let prev = k > 0 ? peaks[k - 1].index : max(0, p.index - Int(2.5 * fps))
            let next = k + 1 < peaks.count ? peaks[k + 1].index : min(raw.count - 1, p.index + Int(2.5 * fps))
            found.append((edge(filtered, from: prev, to: p.index, last: true), p.index, edge(filtered, from: p.index, to: next, last: false)))
        }
        // Getting up from the bench or out of the machine after the last rep: the hip
        // travels away from where it was for the set. Only moves with a still hip; on the others
        // (squats, hinge, hip thrust, crunch) the hip is part of the rep.
        if [.curl, .pulldown, .dumbbellPress].contains(move), found.count > 2 {
            let hips = found.map { pose(frames[$0.peak], side) }
            let ys = hips.compactMap(\.hipY), thighs = hips.compactMap(\.thigh)
            if !ys.isEmpty, !thighs.isEmpty {
                let base = percentile(ys, 0.5), thigh = percentile(thighs, 0.5)
                while found.count > 2, let last = found.last, thigh > 0,
                      (last.start...last.peak).contains(where: { i in pose(frames[i], side).hipY.map { abs($0 - base) > leaves * thigh } ?? false }) {
                    found.removeLast()
                }
            }
        }
        let countedOnly = move == .countOnly || (move.needsSide && (view == .front || view == .back))
        var reps = found.map { FormMoveRep(start: frames[$0.start].time, peak: frames[$0.peak].time, end: frames[$0.end].time) }
        if !countedOnly, !found.isEmpty, !(move.againstTheSet && found.count < usualNeeds) {
            let judged = judge(move, frames, found, side, view)
            for i in reps.indices { (reps[i].ok, reps[i].value) = judged[i] }
        }
        return FormMoveResult(move: move, view: view, countedOnly: countedOnly, reps: reps)
    }

    // MARK: The signal

    enum Side { case left, right }

    private static func joints(_ s: Side) -> (sh: FormJoint, el: FormJoint, wr: FormJoint, hip: FormJoint, kn: FormJoint, an: FormJoint) {
        s == .left ? (.leftShoulder, .leftElbow, .leftWrist, .leftHip, .leftKnee, .leftAnkle)
            : (.rightShoulder, .rightElbow, .rightWrist, .rightHip, .rightKnee, .rightAnkle)
    }

    /// The working side: for one-arm moves the arm that moves more, otherwise the
    /// side the camera sees more often.
    static func workingSide(_ frames: [FormFrame], _ move: FormMove) -> Side {
        func range(_ s: Side) -> Double {
            let v = fill(frames.map { signal($0, move, s) })
            guard v.count > 4 else { return 0 }
            return percentile(v, 0.9) - percentile(v, 0.1)
        }
        func seen(_ s: Side) -> Int {
            let j = joints(s)
            return frames.reduce(0) { n, f in n + [j.sh, j.el, j.wr, j.hip, j.kn, j.an].filter { f.points[$0] != nil }.count }
        }
        switch move {
        case .lateralRaise, .overheadExtension, .dumbbellPress:
            let l = range(.left), r = range(.right)
            if abs(l - r) > 0.25 * max(l, r) { return l > r ? .left : .right }
        default: break
        }
        return seen(.left) >= seen(.right) ? .left : .right
    }

    /// The curve whose peaks are the working position of each rep (y goes up).
    static func signal(_ f: FormFrame, _ move: FormMove, _ side: Side) -> Double? {
        let j = joints(side), p = f.points
        switch move {
        case .machineSquat, .hinge:
            guard let h = p[j.hip] else { return nil }
            return -Double(h.y)
        case .pushdown, .pulldown, .dumbbellPress:
            guard let w = p[j.wr], let s = p[j.sh] else { return nil }
            return -Double(w.y - s.y)
        case .row:
            guard let w = p[j.wr], let s = p[j.sh] else { return nil }
            return -abs(Double(w.x - s.x))
        case .overheadExtension:
            guard let s = p[j.sh], let e = p[j.el], let w = p[j.wr] else { return nil }
            return FormAnalysis.angle(s, e, w)
        case .lateralRaise:
            guard let h = p[j.hip], let s = p[j.sh], let e = p[j.el] else { return nil }
            return FormAnalysis.angle(h, s, e)
        case .crunch:
            guard let h = p[j.hip], let s = p[j.sh] else { return nil }
            return FormAnalysis.lean(h, s)
        case .curl:
            // Either hand, so alternating curls count every rep: the wrist that is higher.
            let up = [Side.left, .right].compactMap { s -> Double? in
                let k = joints(s)
                guard let w = p[k.wr], let sh = p[k.sh] else { return nil }
                return Double(w.y - sh.y)
            }
            return up.max()
        case .countOnly:
            // A press away from the body or a hip thrust: the wrist or the hip goes up.
            if let w = p[j.wr], let s = p[j.sh] { return Double(w.y - s.y) }
            return p[j.hip].map { Double($0.y) }
        }
    }

    // MARK: Verdicts

    private struct Pose {
        var elbow: Double?, upperArm: Double?, trunk: Double?, knee: Double?, hipY: Double?, thigh: Double?
        var hipX: Double?, wristBelowShoulder: Double?
    }

    private static func pose(_ f: FormFrame, _ side: Side) -> Pose {
        let j = joints(side), p = f.points
        var r = Pose()
        if let s = p[j.sh], let e = p[j.el], let w = p[j.wr] {
            r.elbow = FormAnalysis.angle(s, e, w)
            let ua = FormAnalysis.distance(s, e)
            if ua > 0 { r.wristBelowShoulder = Double(s.y - w.y) / ua }
        }
        if let h = p[j.hip], let s = p[j.sh] {
            r.trunk = FormAnalysis.lean(h, s)
            if let e = p[j.el] { r.upperArm = FormAnalysis.angle(h, s, e) }
        }
        if let h = p[j.hip], let k = p[j.kn] {
            r.hipY = Double(h.y); r.hipX = Double(h.x); r.thigh = FormAnalysis.distance(h, k)
            if let a = p[j.an] { r.knee = FormAnalysis.angle(h, k, a) }
        }
        return r
    }

    /// One verdict per rep: (ok, the number behind it). nil ok: not measurable in that rep.
    private static func judge(_ move: FormMove, _ frames: [FormFrame], _ found: [(start: Int, peak: Int, end: Int)], _ side: Side, _ view: FormView) -> [(Bool?, Int?)] {
        let at = found.map { pose(frames[$0.peak], side) }
        let back = found.map { pose(frames[$0.end], side) }
        let before = found.map { pose(frames[$0.start], side) }
        let r5 = FormAnalysis.round5
        func med(_ xs: [Double?]) -> Double? { let v = xs.compactMap { $0 }; return v.isEmpty ? nil : percentile(v, 0.5) }
        switch move {
        case .machineSquat:
            // The platform hides the foot, so the knee angle at the bottom against the set.
            guard let m = med(at.map(\.knee)) else { return found.map { _ in (nil, nil) } }
            return at.map { p in p.knee.map { ($0 <= m + 10, r5($0)) } ?? (nil, nil) }
        case .hinge:
            guard let m = med(at.map(\.trunk)) else { return found.map { _ in (nil, nil) } }
            return zip(at, back).map { p, o in
                guard let t = p.trunk else { return (nil, nil) }
                return (abs(t - m) <= 10 && (o.trunk ?? 0) <= 10, r5(t))
            }
        case .pushdown:
            // How far the upper arm swings forward from the bottom to the top: elbows at the
            // sides. The top the rep starts from, so a next rep's swing never counts here.
            return zip(at, before).map { p, o in
                guard let a = p.upperArm, let b = o.upperArm else { return (nil, nil) }
                let d = r5(b - a)
                return (d <= 20, max(0, d))
            }
        case .overheadExtension:
            let m = med(back.map(\.elbow))
            return zip(at, back).enumerated().map { i, po in
                guard let top = po.0.elbow else { return (nil, nil) }
                // After the last rep the rope is let go: that is no bottom.
                let deep = i == found.count - 1 || m == nil || (po.1.elbow ?? 0) <= m! + 15
                return (top >= 150 && deep, r5(top))
            }
        case .lateralRaise:
            // From the front or the back a trunk swinging forward and back can't be seen,
            // so only the arm's height is judged there.
            let ref = view == .front || view == .back ? nil : med(back.map(\.trunk))
            return at.map { p in
                guard let a = p.upperArm else { return (nil, nil) }
                let still = ref == nil || p.trunk == nil || abs(p.trunk! - ref!) <= 10
                return (a >= 80 && still, r5(a))
            }
        case .row:
            // Against the usual trunk of the set, so one jumpy frame doesn't decide it.
            guard let ref = med(back.map(\.trunk)) else { return found.map { _ in (nil, nil) } }
            return at.map { p in p.trunk.map { (abs($0 - ref) <= 10, r5($0 - ref)) } ?? (nil, nil) }
        case .pulldown:
            // Rising off the seat: the hip moves more than 15% of thigh length during the rep.
            guard let base = med(at.map(\.hipY)), let thigh = med(at.map(\.thigh)), thigh > 0 else { return found.map { _ in (nil, nil) } }
            return found.map { r in
                let ys = (r.start...r.end).compactMap { pose(frames[$0], side).hipY }
                guard let rise = ys.map({ abs($0 - base) / thigh }).max() else { return (nil, nil) }
                return (rise <= 0.15, nil)
            }
        case .crunch:
            guard let m = med(at.map(\.trunk)), let thigh = med(at.map(\.thigh)), thigh > 0 else { return found.map { _ in (nil, nil) } }
            return zip(at, back).map { p, o in
                guard let t = p.trunk else { return (nil, nil) }
                let shift = (p.hipX != nil && o.hipX != nil) ? abs(p.hipX! - o.hipX!) / thigh : 0
                return (t >= m - 15 && shift <= 0.15, r5(t))
            }
        case .dumbbellPress:
            // Lockout: the straightest elbow near the top (the band edge can come a moment too early).
            let depth = med(at.map(\.wristBelowShoulder))
            let window = Int(0.5 * (framesPerSecond(frames) ?? 30))
            return found.enumerated().map { i, r in
                let near = max(0, r.end - window)...min(frames.count - 1, r.end + window)
                guard let top = near.compactMap({ pose(frames[$0], side).elbow }).max() else { return (nil, nil) }
                let same = depth == nil || at[i].wristBelowShoulder == nil || abs(at[i].wristBelowShoulder! - depth!) <= 0.15
                return (top >= 150 && same, r5(top))
            }
        case .curl:
            // Per rep the arm that curled: how far its upper arm turns from the start to the
            // top (the elbow coming forward or back), and how far the trunk leans meanwhile.
            // Directions in the picture, so an incline bench or a turned body changes nothing.
            func turn(_ a: CGPoint?, _ b: CGPoint?, _ c: CGPoint?, _ d: CGPoint?) -> Double? {
                guard let a, let b, let c, let d else { return nil }
                var t = abs(atan2(Double(b.y - a.y), Double(b.x - a.x)) - atan2(Double(d.y - c.y), Double(d.x - c.x))) * 180 / .pi
                if t > 180 { t = 360 - t }
                return t
            }
            let measured: [(swing: Double, sway: Double)?] = found.map { r in
                let arm = [Side.left, .right].max { a, b in
                    (pose(frames[r.peak], a).wristBelowShoulder ?? 9) > (pose(frames[r.peak], b).wristBelowShoulder ?? 9)
                }!
                let j = joints(arm), p = frames[r.peak].points, o = frames[r.start].points
                guard let swing = turn(o[j.sh], o[j.el], p[j.sh], p[j.el]) else { return nil }
                return (swing, turn(o[j.hip], o[j.sh], p[j.hip], p[j.sh]) ?? 0)
            }
            // Some elbow travel is normal at the top of a curl: a rep is off when its elbow
            // travels clearly more than the set's usual, or the trunk swings.
            guard let usual = med(measured.map { $0?.swing }) else { return found.map { _ in (nil, nil) } }
            return measured.map { m in
                guard let m else { return (nil, nil) }
                return (m.swing <= min(curlSwing, usual + curlExtra) && m.sway <= curlSway, r5(m.swing))
            }
        case .countOnly:
            return found.map { _ in (nil, nil) }
        }
    }

    // MARK: Reps

    struct Peak: Equatable { var index: Int; var prominence: Double }

    /// Local maxima at least `distance` frames apart, with their prominence (how far
    /// the curve must go down before it rises higher, the lower of both sides).
    static func findPeaks(_ y: [Double], distance: Int) -> [Peak] {
        guard y.count > 2 else { return [] }
        var cands: [Int] = []
        var i = 1
        while i < y.count - 1 {
            if y[i] > y[i - 1] {
                var j = i
                while j + 1 < y.count, y[j + 1] == y[i] { j += 1 }
                if j + 1 < y.count, y[j + 1] < y[i] { cands.append((i + j) / 2) }
                i = j + 1
            } else { i += 1 }
        }
        // Higher peaks first win their neighbourhood.
        var keep = Set<Int>()
        for c in cands.sorted(by: { y[$0] > y[$1] }) where !keep.contains(where: { abs($0 - c) < distance }) {
            keep.insert(c)
        }
        return keep.sorted().map { c in
            var l = c, lmin = y[c]
            while l > 0, y[l - 1] <= y[c] { l -= 1; lmin = min(lmin, y[l]) }
            var r = c, rmin = y[c]
            while r + 1 < y.count, y[r + 1] <= y[c] { r += 1; rmin = min(rmin, y[r]) }
            return Peak(index: c, prominence: y[c] - max(lmin, rmin))
        }
    }

    /// The set: peaks of at least 40% of the strong ones' prominence, at about the
    /// usual height, then the longest run with no gap over 2.5× the usual one (walking
    /// to the phone and away falls off). A first or last rep much sooner or later than the
    /// usual gap is getting the weight into place or putting it back; a last rep that stays
    /// in the working position much longer than the others is getting out of a machine.
    static func theSet(_ peaks: [Peak], y: [Double], times: [Double], holdsLast: Bool = true) -> [Peak] {
        guard !peaks.isEmpty else { return [] }
        let strong = percentile(peaks.map(\.prominence), 0.8)
        var reps = peaks.filter { $0.prominence >= peakShare * strong }
        guard reps.count > 2 else { return reps }
        let level = percentile(reps.map { y[$0.index] }, 0.5), usualProminence = percentile(reps.map(\.prominence), 0.5)
        reps = reps.filter { abs(y[$0.index] - level) <= levelShare * usualProminence }
        guard reps.count > 2 else { return reps }
        let gaps = zip(reps.dropFirst(), reps).map { times[$0.index] - times[$1.index] }
        let limit = setGap * percentile(gaps, 0.5)
        // Runs of reps split by long gaps; a pause between two runs of 3+ reps each is
        // still the set (rest-pause, slow reps), a lone movement before or after is not.
        var runs: [Range<Int>] = [], start = 0
        for i in 1...reps.count where i == reps.count || gaps[i - 1] > limit {
            if let prev = runs.last, prev.count >= 3, i - start >= 3, gaps[start - 1] <= setPause {
                runs[runs.count - 1] = prev.lowerBound..<i
            } else { runs.append(start..<i) }
            start = i
        }
        let best = runs.max { $0.count < $1.count }!
        var run = Array(reps[best])
        guard run.count > 2 else { return run }
        // Measured against the usual depth: a first rep from outside the machine has a
        // huge prominence, which must not stretch its hold.
        let depth = percentile(run.map(\.prominence), 0.5)
        func hold(_ p: Peak) -> Double {
            let limit = y[p.index] - band * depth
            var a = p.index, b = p.index
            while a > 0, y[a - 1] >= limit { a -= 1 }
            while b + 1 < y.count, y[b + 1] >= limit { b += 1 }
            return times[b] - times[a]
        }
        let usual = percentile(run.map(hold), 0.5)
        // After the last overhead extension the arms stay straight while the rope is let go.
        if holdsLast, run.count > 2, let last = run.last, hold(last) > edgePause * max(usual, hold(run[run.count - 2])) { run.removeLast() }
        let usualGap = percentile(zip(run.dropFirst(), run).map { times[$0.index] - times[$1.index] }, 0.5)
        func gap(_ a: Peak, _ b: Peak) -> Double { abs(times[b.index] - times[a.index]) }
        func odd(_ g: Double) -> Bool { g < edgeRush * usualGap || g > edgeLate * usualGap }
        while run.count > 2, odd(gap(run[0], run[1])) { run.removeFirst() }
        // Reps slowing down towards failure: the last gap is weighed against the one before.
        while run.count > 3 {
            let g = gap(run[run.count - 1], run[run.count - 2]), before = gap(run[run.count - 2], run[run.count - 3])
            guard g < edgeRush * usualGap || g > edgeLate * max(usualGap, before) else { break }
            run.removeLast()
        }
        return run
    }

    /// Where the movement leaves (last = true, searching back from the peak) or
    /// reaches (searching forward) the start position: within 10% of the range.
    private static func edge(_ y: [Double], from a: Int, to b: Int, last: Bool) -> Int {
        let seg = Array(y[min(a, b)...max(a, b)])
        let peak = last ? seg.last! : seg.first!
        let low = seg.min()!
        let limit = low + band * (peak - low)
        if last {
            let k = seg.lastIndex { $0 <= limit } ?? 0
            return min(a, b) + k
        }
        let k = seg.firstIndex { $0 <= limit } ?? seg.count - 1
        return min(a, b) + k
    }

    // MARK: Maths

    private static func framesPerSecond(_ f: [FormFrame]) -> Double? {
        guard f.count > 1, let a = f.first?.time, let b = f.last?.time, b > a else { return nil }
        return Double(f.count - 1) / (b - a)
    }

    /// Gaps filled by straight lines between known values.
    static func fill(_ xs: [Double?]) -> [Double] {
        let known = xs.indices.filter { xs[$0] != nil }
        guard let first = known.first, let last = known.last else { return [] }
        var out = [Double](repeating: 0, count: xs.count)
        var k = 0
        for i in xs.indices {
            if i <= first { out[i] = xs[first]!; continue }
            if i >= last { out[i] = xs[last]!; continue }
            while known[k + 1] < i { k += 1 }
            let a = known[k], b = known[k + 1]
            out[i] = xs[a]! + (xs[b]! - xs[a]!) * Double(i - a) / Double(b - a)
        }
        return out
    }

    private static func movingAverage(_ xs: [Double], _ n: Int) -> [Double] {
        xs.indices.map { i in
            let lo = max(0, i - n / 2), hi = min(xs.count - 1, i + n / 2)
            return xs[lo...hi].reduce(0, +) / Double(hi - lo + 1)
        }
    }

    /// Spikes of a frame or two must not move the start or end of a movement.
    private static func medianFilter(_ xs: [Double], _ n: Int) -> [Double] {
        xs.indices.map { i in
            let lo = max(0, i - n / 2), hi = min(xs.count - 1, i + n / 2)
            return percentile(Array(xs[lo...hi]), 0.5)
        }
    }

    static func percentile(_ xs: [Double], _ p: Double) -> Double {
        let s = xs.sorted()
        return s[min(s.count - 1, Int(Double(s.count - 1) * p))]
    }
}

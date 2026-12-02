import Charts
import SwiftUI

/// Heart rate on the finished gym workout (concept 08, Summary): the whole
/// workout's curve, average, maximum and time, and the time in each zone.
/// From the readings this phone saw while it ran; none, no card.
struct WorkoutHeartCard: View {
    let trail: [(date: Date, bpm: Double)]
    let start: Date
    let end: Date
    var avg: Double?
    var max: Double?
    /// The athlete's zone floors in bpm, Z1 first (the training profile).
    var zoneLows: [Double] = []

    private var points: [(date: Date, bpm: Double)] { trail.filter { $0.date >= start && $0.date <= end && $0.bpm > 0 } }

    var body: some View {
        let points = points
        VStack(alignment: .leading, spacing: 8) {
            SectionLabel(text: "Tep")
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .firstTextBaseline, spacing: 18) {
                    stat("Průměr", avg ?? points.map(\.bpm).reduce(0, +) / Double(Swift.max(1, points.count)), unit: "bpm")
                    stat("Maximum", max ?? points.map(\.bpm).max() ?? 0, unit: "bpm")
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: TrainingModeView.clock(Int(end.timeIntervalSince(start)))).font(Typo.number(22)).foregroundStyle(Palette.ink)
                        Text("Čas").font(Typo.caption).foregroundStyle(Palette.muted)
                    }
                }
                Chart(points.indices, id: \.self) { i in
                    LineMark(x: .value("Čas", points[i].date), y: .value("Tep", points[i].bpm))
                        .interpolationMethod(.monotone)
                        .foregroundStyle(Palette.rust)
                }
                .chartYScale(domain: .automatic(includesZero: false))
                .chartXAxis {
                    AxisMarks(values: .automatic(desiredCount: 4)) { value in
                        AxisGridLine().foregroundStyle(Palette.hairline)
                        AxisValueLabel {
                            if let date = value.as(Date.self) {
                                Text(verbatim: L10n.f("%@ min", Fmt.int(Double(Int(date.timeIntervalSince(start) / 60)))))
                            }
                        }
                    }
                }
                .frame(height: 150)
                .accessibilityLabel(Text("Tep během tréninku"))
                if zoneLows.count > 1 { zones(points) }
            }
            .padding(18)
            .cardSurface(cornerRadius: 20)
        }
    }

    private func stat(_ title: String, _ value: Double, unit: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(verbatim: Fmt.int(value)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                Text(verbatim: unit).font(Typo.caption).foregroundStyle(Palette.muted)
            }
            Text(L10n.tr(title)).font(Typo.caption).foregroundStyle(Palette.muted)
        }
    }

    /// Time in zones: each reading counts until the next, at most a minute.
    private func zones(_ points: [(date: Date, bpm: Double)]) -> some View {
        let seconds = Self.secondsInZones(points, lows: zoneLows, end: end)
        let total = Swift.max(1, seconds.reduce(0, +))
        return VStack(alignment: .leading, spacing: 8) {
            Text("Čas v zónách").font(Typo.caption).foregroundStyle(Palette.muted)
            ForEach(zoneLows.indices, id: \.self) { i in
                HStack(spacing: 10) {
                    Text(verbatim: "\(i + 1)").font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.ink).frame(width: 14)
                    Text(verbatim: range(i)).font(Typo.caption).foregroundStyle(Palette.muted).frame(width: 82, alignment: .leading)
                    GeometryReader { geo in
                        Capsule().fill(Palette.Zone.color(i))
                            .frame(width: Swift.max(seconds[i] > 0 ? 4 : 0, geo.size.width * Double(seconds[i]) / Double(total)))
                    }
                    .frame(height: 8)
                    Text(verbatim: TrainingModeView.clock(seconds[i])).font(Typo.caption).monospacedDigit().foregroundStyle(Palette.ink)
                        .frame(width: 48, alignment: .trailing)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    /// "up to 104", "105 to 122", "156 and up".
    private func range(_ i: Int) -> String {
        let low = Int(zoneLows[i])
        if i == 0 { return L10n.f("do %@", Fmt.int(Double(Int(zoneLows[1]) - 1))) }
        if i == zoneLows.count - 1 { return L10n.f("%@ a víc", Fmt.int(Double(low))) }
        return L10n.f("%@ až %@", Fmt.int(Double(low)), Fmt.int(Double(Int(zoneLows[i + 1]) - 1)))
    }

    static func secondsInZones(_ points: [(date: Date, bpm: Double)], lows: [Double], end: Date) -> [Int] {
        var out = Array(repeating: 0.0, count: lows.count)
        for (i, point) in points.enumerated() {
            let next = i + 1 < points.count ? points[i + 1].date : end
            let zone = lows.lastIndex { point.bpm >= $0 } ?? 0
            out[zone] += Swift.min(60, Swift.max(0, next.timeIntervalSince(point.date)))
        }
        return out.map { Int($0) }
    }
}

/// Muscles on the finished gym workout (concept 08, Summary): the sets each
/// muscle got today. A set counts whole for the exercise's main muscles and
/// half for those that help.
struct WorkoutMusclesCard: View {
    /// Muscle → sets today, most first.
    let sets: [(muscle: String, sets: Double)]

    /// From the done work sets and each exercise's muscles (0–1).
    static func sets(_ exercises: [GymExercise], muscles: [String: [String: Double]]) -> [(muscle: String, sets: Double)] {
        var out: [String: Double] = [:]
        for exercise in exercises {
            let done = Double(exercise.sets.filter { $0.done && !$0.warmup }.count)
            guard done > 0, let map = muscles[exercise.name] else { continue }
            var groups: [String: Double] = [:]
            for (muscle, share) in map {
                let part = share >= BodyMap.primary ? 1 : share >= BodyMap.secondary ? 0.5 : 0
                let id = BodyFigure.choice(muscle)
                groups[id] = Swift.max(groups[id] ?? 0, part)
            }
            for (id, part) in groups where part > 0 { out[id, default: 0] += done * part }
        }
        return out.map { (muscle: $0.key, sets: $0.value) }.sorted { $0.sets == $1.sets ? $0.muscle < $1.muscle : $0.sets > $1.sets }
    }

    var body: some View {
        let top = sets.first?.sets ?? 1
        VStack(alignment: .leading, spacing: 8) {
            SectionLabel(text: "Procvičené svaly")
            VStack(alignment: .leading, spacing: 10) {
                Text("Série dnes").font(Typo.caption).foregroundStyle(Palette.muted)
                ForEach(sets, id: \.muscle) { item in
                    HStack(spacing: 10) {
                        Text(verbatim: BodyFigure.label(item.muscle)).font(Typo.small).foregroundStyle(Palette.ink)
                            .frame(width: 110, alignment: .leading).lineLimit(1)
                        GeometryReader { geo in
                            Capsule().fill(Palette.Sport.gym).frame(width: Swift.max(4, geo.size.width * item.sets / top))
                        }
                        .frame(height: 8)
                        Text(verbatim: L10n.plural("%lld sérií", Int(item.sets.rounded()))).font(Typo.caption).monospacedDigit()
                            .foregroundStyle(Palette.muted).frame(width: 64, alignment: .trailing)
                    }
                    .accessibilityElement(children: .combine)
                }
                Text("Série, které každý sval dnes dostal. Série se počítá celá hlavnímu svalu cviku a napůl svalům, které pomáhají.")
                    .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            }
            .padding(18)
            .cardSurface(cornerRadius: 20)
        }
    }
}

/// "After this workout" in the gym summary (concept 08, Petr's order: after
/// Muscles): the week's muscle load with the usual week, the next hard leg
/// day and when each muscle worked today is fresh again. Each part only when
/// the server has it.
struct WorkoutAfterCard: View {
    let load: TrainingSnapshot.LoadView?
    let fatigue: MuscleFatigue?
    /// Muscles worked today, most sets first (WorkoutMusclesCard.sets).
    let worked: [String]
    let today: String

    private var recovery: [MuscleFatigue.Muscle] {
        let all = fatigue?.muscles ?? []
        // A choice is one muscle or the shoulder's parts: the part fresh last.
        return worked.compactMap { choice in
            all.filter { BodyFigure.ids(choice).contains($0.id) && $0.readyDate != nil }.max { ($0.readyDate ?? "") < ($1.readyDate ?? "") }
        }
        .prefix(6).map { $0 }
    }

    private var legsReady: String? {
        guard let ready = fatigue?.groups?.first(where: { $0.id == "legs" })?.readyDate, ready > today else { return nil }
        return ready
    }

    var hasContent: Bool { (load?.load != nil && load?.usual != nil) || legsReady != nil || !recovery.isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SectionLabel(text: "Po tomto tréninku")
            VStack(alignment: .leading, spacing: 14) {
                if let load, let now = load.load, let usual = load.usual {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline) {
                            Text("Zátěž v týdnu").font(Typo.small).foregroundStyle(Palette.secondary)
                            Spacer(minLength: 8)
                            Text(verbatim: Fmt.int(now)).font(Typo.number(22)).foregroundStyle(Palette.ink)
                        }
                        Text(verbatim: L10n.f("%@ za posledních 7 dní, %@ je tvůj obvyklý týden", Fmt.int(now), Fmt.int(usual)))
                            .font(Typo.caption).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
                        if let level = LoadWords.level(load.level) {
                            Text(verbatim: level).font(Typo.caption.weight(.semibold)).foregroundStyle(Palette.secondary)
                        }
                    }
                }
                if let legsReady {
                    HStack(alignment: .firstTextBaseline) {
                        Text("Další těžký den nohou").font(Typo.small).foregroundStyle(Palette.secondary)
                        Spacer(minLength: 8)
                        Text(verbatim: L10n.f("Znovu od %@", Fmt.relativeDay(legsReady, today: today))).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    }
                }
                if !recovery.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Zotavení").font(Typo.caption).foregroundStyle(Palette.muted)
                        ForEach(recovery) { muscle in
                            HStack(spacing: 10) {
                                Text(verbatim: muscle.label).font(Typo.small).foregroundStyle(Palette.ink).lineLimit(1)
                                Spacer(minLength: 8)
                                Text(verbatim: muscle.readyDate.map { $0 <= today ? L10n.tr("Odpočatý") : L10n.f("Odpočatý %@", Fmt.relativeDay($0, today: today)) } ?? "")
                                    .font(Typo.small).foregroundStyle(muscle.readyDate.map { $0 <= today } == true ? Palette.green : Palette.secondary)
                            }
                        }
                    }
                }
                Text("Odhad z tvých tréninků, ne měření těla.").font(Typo.caption).foregroundStyle(Palette.faint)
            }
            .padding(18)
            .cardSurface(cornerRadius: 20)
        }
    }
}

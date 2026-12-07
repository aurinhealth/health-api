import SwiftUI

/// The food version's workouts between the meals (src/food-workouts.js,
/// Petr 2026-11-29): each at its time; one planned without a time sits where
/// that sport usually starts on that weekday, with "Přesunout". A move is kept
/// on this phone for that day.
struct FoodWorkout: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let title: String
    let sport: String?
    let status: String
    let minutes: Int?
    let time: String
    let guessed: Bool?
    /// A ride or run: what to eat on the way, and to drink per hour from an hour on (src/food-workouts.js workoutFuel).
    let fuel: Fuel?

    struct Fuel: Decodable, Equatable, Sendable {
        let eatKcal: Int?
        var carbsPerHour: Int? = nil
        var eatKcalPerHour: Int? = nil
        let drinkMlPerHour: Int?
    }
}

/// Computes the fueling relationship between a workout and surrounding meals.
enum FoodWorkoutTimeline: Sendable {
    struct Relation: Equatable, Sendable {
        let beforeMeal: String?
        let afterMeal: String?

        var caption: String? {
            switch (beforeMeal, afterMeal) {
            case let (b?, a?): return L10n.f("Příprava: %@ → Navazuje: %@", b, a)
            case let (b?, nil): return L10n.f("Příprava: %@", b)
            case let (nil, a?): return L10n.f("Navazuje: %@", a)
            case (nil, nil): return nil
            }
        }
    }

    static func minutes(of hhmm: String) -> Int? {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        guard let h = parts.first, (0...23).contains(h) else { return nil }
        let m = parts.count > 1 ? parts[1] : 0
        guard (0...59).contains(m) else { return nil }
        return h * 60 + m
    }

    static func relation(workoutTime: String, durationMinutes: Int?, meals: [(name: String, time: String)]) -> Relation {
        guard let startMin = minutes(of: workoutTime), !meals.isEmpty else {
            return Relation(beforeMeal: nil, afterMeal: nil)
        }
        let endMin = startMin + max(0, durationMinutes ?? 0)
        let timed = meals.compactMap { m -> (name: String, min: Int)? in
            guard let t = minutes(of: m.time) else { return nil }
            return (m.name, t)
        }
        let before = timed
            .filter { $0.min <= startMin && startMin - $0.min <= 360 }
            .max(by: { $0.min < $1.min })?
            .name
        let after = timed
            .filter { $0.min >= endMin && $0.min - endMin <= 360 }
            .min(by: { $0.min < $1.min })?
            .name
            ?? timed
                .filter { $0.min > startMin && $0.min - startMin <= 360 }
                .min(by: { $0.min < $1.min })?
                .name
        return Relation(beforeMeal: before, afterMeal: after)
    }
}

/// The times moved on this phone: "2026-11-29:planned:123" → "HH:MM", as JSON;
/// days gone by are dropped on every write.
enum WorkoutTimes {
    static let key = "foodWorkoutTimes"
    static func read(_ text: String) -> [String: String] {
        (try? JSONDecoder().decode([String: String].self, from: Data(text.utf8))) ?? [:]
    }
    static func time(_ text: String, date: String, workout: FoodWorkout) -> String {
        read(text)[date + ":" + workout.id] ?? workout.time
    }
    static func write(_ text: String, date: String, id: String, time: String) -> String {
        var all = read(text).filter { String($0.key.prefix(10)) >= date }
        all[date + ":" + id] = time
        let data = (try? JSONEncoder().encode(all)) ?? Data("{}".utf8)
        return String(decoding: data, as: UTF8.self)
    }
}

struct FoodWorkoutRow: View {
    let workout: FoodWorkout
    let date: String
    var mealBefore: String? = nil
    var mealAfter: String? = nil
    var indented: Bool = true
    @AppStorage(WorkoutTimes.key) private var stored = ""
    @State private var moving = false

    private var time: String { WorkoutTimes.time(stored, date: date, workout: workout) }
    private var moved: Bool { WorkoutTimes.read(stored)[date + ":" + workout.id] != nil }
    private var sportColor: Color { SportDisc.color(workout.sport ?? "other") }
    private var caption: String? {
        FoodWorkoutTimeline.Relation(beforeMeal: mealBefore, afterMeal: mealAfter).caption
    }

    var body: some View {
        HStack(alignment: .center, spacing: indented ? 10 : 0) {
            if indented { timelineRail }
            card
        }
        .sheet(isPresented: $moving) {
            MoveWorkoutSheet(time: time) { picked in
                stored = WorkoutTimes.write(stored, date: date, id: workout.id, time: picked)
                moving = false
            }
            .presentationDetents([.medium])
        }
    }

    private var timelineRail: some View {
        VStack(spacing: 0) {
            Rectangle()
                .fill(mealBefore == nil ? Color.clear : sportColor.opacity(0.45))
                .frame(width: 2)
            HStack(spacing: 0) {
                Circle()
                    .fill(sportColor)
                    .frame(width: 7, height: 7)
                Rectangle()
                    .fill(sportColor.opacity(0.65))
                    .frame(width: 8, height: 2)
            }
            Rectangle()
                .fill(mealAfter == nil ? Color.clear : sportColor.opacity(0.45))
                .frame(width: 2)
        }
        .frame(width: 24)
        .accessibilityHidden(true)
    }

    private var card: some View {
        HStack(spacing: 12) {
            SportDisc(sport: workout.sport ?? "other", state: SportDisc.State(status: workout.status), size: 36)
            VStack(alignment: .leading, spacing: 3) {
                // The whole name (Petr 2026-11-29: "Strength — Push: chest,…" was cut).
                Text(verbatim: workout.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.muted)
                if let caption {
                    Text(verbatim: caption).font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let fuelText {
                    Text(verbatim: fuelText).font(Typo.caption.weight(.medium)).foregroundStyle(Palette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 1)
                }
                if workout.guessed == true && !moved && workout.status == "planned" {
                    Text("Čas odhadnutý podle toho, kdy obvykle trénuješ").font(Typo.caption).foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
            if workout.status == "planned" {
                Button { moving = true } label: {
                    Text("Přesunout").font(.subheadline.weight(.semibold)).foregroundStyle(Palette.ink)
                        .padding(.horizontal, 14).frame(height: 36)
                        .background(Palette.track, in: Capsule())
                        .tapTarget(width: 44, height: 44)
                }
                .buttonStyle(.plain)
            }
        }
        // Its own cell, tinted with the sport's colour (jidlo-meals-detail-v10).
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(sportColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Palette.hairline, lineWidth: 1))
    }

    private var fuelText: String? {
        guard let fuel = workout.fuel else { return nil }
        var parts: [String] = []
        if let g = fuel.carbsPerHour, g > 0 { parts.append(L10n.f("Sacharidy %lld g/h", g)) }
        if let kcal = fuel.eatKcal, kcal > 0 { parts.append(L10n.f("Sněz %@ kcal", Fmt.int(Double(kcal)))) }
        if let ml = fuel.drinkMlPerHour, ml > 0 { parts.append(L10n.f("Pij %@ ml/h", Fmt.int(Double(ml)))) }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private var line: String {
        let clock = ClockText.format(time)
        guard let minutes = workout.minutes, minutes > 0 else { return clock }
        return clock + ", " + Fmt.duration(minutes)
    }
}

private struct MoveWorkoutSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var date: Date
    let save: (String) -> Void

    init(time: String, save: @escaping (String) -> Void) {
        let parts = time.split(separator: ":").compactMap { Int($0) }
        let start = Calendar.current.date(bySettingHour: parts.first ?? 17, minute: parts.count > 1 ? parts[1] : 0, second: 0, of: Date()) ?? Date()
        _date = State(initialValue: start)
        self.save = save
    }

    var body: some View {
        NavigationStack {
            VStack {
                DatePicker("", selection: $date, displayedComponents: .hourAndMinute)
                    .datePickerStyle(.wheel).labelsHidden()
                Spacer()
            }
            .padding(.horizontal, PageGrid.margin)
            .navigationTitle(L10n.tr("Kdy trénuješ"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(L10n.tr("Zavřít")) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(L10n.tr("Uložit")) {
                        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
                        save(String(format: "%02d:%02d", c.hour ?? 17, c.minute ?? 0))
                    }
                }
            }
        }
    }
}

import SwiftUI

/// The food version's workouts between the meals (src/food-workouts.js,
/// Petr 2026-11-29): each at its time; one planned without a time sits where
/// that sport usually starts on that weekday, with "Přesunout". A move is kept
/// on this phone for that day.
struct FoodWorkout: Decodable, Equatable, Identifiable {
    let id: String
    let title: String
    let sport: String?
    let status: String
    let minutes: Int?
    let time: String
    let guessed: Bool?
    /// A ride or run: what to eat on the way, and to drink per hour from an hour on (src/food-workouts.js workoutFuel).
    let fuel: Fuel?

    struct Fuel: Decodable, Equatable {
        let eatKcal: Int?
        let drinkMlPerHour: Int?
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
    @AppStorage(WorkoutTimes.key) private var stored = ""
    @State private var moving = false

    private var time: String { WorkoutTimes.time(stored, date: date, workout: workout) }
    private var moved: Bool { WorkoutTimes.read(stored)[date + ":" + workout.id] != nil }

    var body: some View {
        HStack(spacing: 12) {
            SportDisc(sport: workout.sport ?? "other", state: SportDisc.State(status: workout.status), size: 36)
            VStack(alignment: .leading, spacing: 2) {
                // The whole name (Petr 2026-11-29: "Strength — Push: chest,…" was cut).
                Text(verbatim: workout.title).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: line).font(Typo.caption).foregroundStyle(Palette.muted)
                if let fuel = workout.fuel, fuel.eatKcal != nil || fuel.drinkMlPerHour != nil {
                    HStack(spacing: 16) {
                        if let kcal = fuel.eatKcal { fuelValue("Sněz", Fmt.int(Double(kcal)) + "\u{00A0}kcal", Palette.ink) }
                        if let ml = fuel.drinkMlPerHour { fuelValue("Pij", Fmt.int(Double(ml)) + "\u{00A0}ml/h", Palette.blue) }
                    }
                    .padding(.top, 2)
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
        .background(SportDisc.color(workout.sport ?? "other").opacity(0.12), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Palette.hairline, lineWidth: 1))
        .sheet(isPresented: $moving) {
            MoveWorkoutSheet(time: time) { picked in
                stored = WorkoutTimes.write(stored, date: date, id: workout.id, time: picked)
                moving = false
            }
            .presentationDetents([.medium])
        }
    }

    private func fuelValue(_ label: LocalizedStringKey, _ value: String, _ color: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(label).font(Typo.caption).foregroundStyle(Palette.muted)
            Text(verbatim: value).font(Typo.caption.weight(.semibold)).foregroundStyle(color).fixedSize()
        }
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

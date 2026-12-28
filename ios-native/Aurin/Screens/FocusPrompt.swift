import SwiftUI

/// "Nastav si zaměření a cíle" on Training, shown while the server says the
/// profile has no main sport and goal yet (/app/api/training profileIncomplete).
struct FocusPromptCard: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: "scope")
                    .scaledFont(16, weight: .semibold, cap: .denseCap)
                    .foregroundStyle(Palette.amber)
                    .frame(width: 34, height: 34)
                    .background(Palette.amberSoft, in: Circle())
                Text("Nastav si zaměření a cíle").font(.body.weight(.medium)).foregroundStyle(Palette.ink)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right").scaledFont(13, weight: .semibold).foregroundStyle(Palette.faint)
            }
            .padding(14)
            .cardSurface(cornerRadius: 18)
            .overlay { RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Palette.amber.opacity(0.35), lineWidth: 1) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// The choices of "Zaměření" and of the first-run setup (SetupFocusPages),
/// outside the views so both read them from anywhere.
enum FocusChoice {
    /// The goal rows, kept as the profile's sportGoal in the athlete's words.
    static let goals = [("fitness", "Zlepšit kondici"), ("race", "Závod"), ("lose", "Zhubnout"), ("muscle", "Síla a svaly")]
    static let goalTexts = ["fitness": "zlepšit kondici", "race": "závod", "lose": "zhubnout", "muscle": "síla a svaly"]
    /// Under Síla a svaly when it is chosen (617 p3; the server, src/diet.js, sets the protein).
    static let muscleNote = "Aurin zvedne bílkoviny asi na 2 g na kg a přidá malý přebytek kalorií."

    /// The profile with the sports and the goal; no sport ticked or no goal leaves it as it was.
    static func applying(_ profile: JSONObject, sports: SportsChoice, goal: String, swims100: Bool?) -> JSONObject {
        var next = sports.kinds.isEmpty ? profile : sports.applied(to: profile)
        if let text = goalTexts[goal] { next["sportGoal"] = .string(text) }
        // Losing weight is also the weight goal of the calorie target, unless one is set already.
        if goal == "lose", !(next["goal"]?.string ?? "").hasPrefix("lose") { next["goal"] = .string("lose_0.5") }
        // Strength and muscle is a small surplus, unless gaining is set already.
        if goal == "muscle", !(next["goal"]?.string ?? "").hasPrefix("gain") { next["goal"] = .string("gain_0.25") }
        // Can't swim 100 m yet: the coach suggests lessons, swims stay in the pool (src/athlete-focus.js).
        if let swims100, sports.swims { next["swims100"] = .bool(swims100) }
        return next
    }

    /// Can't swim 100 m yet: the swims start from first lengths (src/swimming-workouts.js).
    static func saveSwimLevel(_ api: APIClient, sports: SportsChoice, swims100: Bool?) async throws {
        guard let swims100, sports.swims else { return }
        _ = try await api.saveGymPreferences(["experienceBySport": .object(["swim": .string(swims100 ? "auto" : "beginner")])])
    }
}

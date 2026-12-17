import StoreKit
import SwiftUI

// My form, testers only: sharing the measurements of filmed sets with Aurin so
// the rep counting and the verdicts can be checked (src/form-share.js). Asked
// once at the first Check form, two equal buttons and nothing chosen for the
// tester; the switch lives in Settings → Privacy and data. Never a video.

/// The question itself. `answer(true)`: share; `answer(false)`: not now.
struct FormShareConsentSheet: View {
    let answer: (Bool) -> Void

    var body: some View {
        SheetFrame(title: "Moje technika je v betě") {
            VStack(alignment: .leading, spacing: 16) {
                Text("Pomůžeš nám zpřesnit funkci Moje technika? Když zvolíš Sdílet, po každé natočené sérii pošleš Aurinu její měření: cvik, napočítaná opakování s tempem a verdikty, nastavení kamery a polohu 15 bodů těla (včetně nosu a uší) v každém snímku. Žádné video, žádný obrázek. Bereme je jako údaje o zdraví a používáme je jen ke kontrole toho, jak Moje technika počítá a hodnotí. Uchováváme je nejdéle 180 dní. Je to dobrovolné a Moje technika funguje stejně i bez toho. Natáčej jen sebe. Sdílení kdykoli vypneš v Nastavení → Soukromí a data, a sdílená měření se tím smažou.")
                    .font(Typo.body).foregroundStyle(Palette.ink).fixedSize(horizontal: false, vertical: true)
                Link("Zásady ochrany soukromí", destination: L10n.legalURL("privacy"))
                    .font(Typo.body)
                HStack(spacing: 10) {
                    SecondaryButton(title: "Teď ne") { answer(false) }
                    SecondaryButton(title: "Sdílet") { answer(true) }
                }
            }
        }
        .glassSheetBackground()
    }
}

/// The switch in Settings → Privacy and data; shown only to accounts that have My form.
struct FormShareSwitch: View {
    @Environment(AppModel.self) private var model
    @State private var offered = false
    @State private var on = false
    @State private var asking = false

    var body: some View {
        VStack(spacing: 0) {
            if offered {
                SettingsDivider()
                SettingsToggle(title: "Měření z Moje technika", subtitle: "Sdílet měření natočených sérií s Aurinem, bez videa",
                               isOn: Binding(get: { on }, set: { want in if want { asking = true } else { set(false) } }),
                               disabled: model.demo)
            }
        }
        .sheet(isPresented: $asking) {
            FormShareConsentSheet { yes in
                asking = false
                if yes { set(true) }
            }
        }
        .task {
            // The same door as FormEntry: the N.2 TestFlight build and Xcode builds only.
            guard !model.demo, FormEntry.formBuild, case .verified(let app)? = try? await AppTransaction.shared,
                  app.environment != .production,
                  let access = try? await model.api.formAccess() else { return }
            offered = access.on
            on = access.share == true
        }
    }

    private func set(_ want: Bool) {
        Task {
            if (try? await model.api.setFormShare(want)) != nil { on = want }
        }
    }
}

/// One filmed set as the server takes it (form-share.js parseFormShare).
enum FormShareBody {
    static func make(title: String, exercise: FormExercise, data: FormResultData, frames: [FormFrame],
                     aspect: Double, lens: FormCamera.Lens, byHand: Bool) -> JSONValue {
        func n(_ v: Double) -> JSONValue { .number((v * 1000).rounded() / 1000) }
        // A frame: its time, then x and y of every joint in FormJoint's order (null: not seen).
        let rows: [JSONValue] = frames.map { f in
            var row: [JSONValue] = [n(f.time)]
            for joint in FormJoint.allCases {
                if let p = f.points[joint] {
                    row.append(n(Double(p.x)))
                    row.append(n(Double(p.y)))
                } else {
                    row.append(.null)
                    row.append(.null)
                }
            }
            return .array(row)
        }
        let reps: [JSONValue] = data.reps.map { rep in
            .object(["start": n(rep.start), "peak": n(rep.peak), "end": n(rep.end),
                     "ok": rep.ok.map { JSONValue.bool($0) } ?? .null,
                     "value": rep.value.map { JSONValue.number(Double($0)) } ?? .null])
        }
        let move: String
        switch exercise {
        case .squat: move = "squat"
        case .move(let m): move = m.rawValue
        }
        let view: String
        switch FormAnalysis.view(FormAnalysis.scaled(frames, aspect)) {
        case .side: view = "side"
        case .front: view = "front"
        case .back: view = "back"
        case .oblique: view = "oblique"
        case .unknown: view = "unknown"
        }
        let info = Bundle.main.infoDictionary
        let app = "\(info?["CFBundleShortVersionString"] as? String ?? "") (\(info?["CFBundleVersion"] as? String ?? ""))"
        return .object([
            "exercise": .string(title), "move": .string(move), "app": .string(app),
            "lens": .string(lens.front ? "front" : lens.wide ? "wide" : "main"), "view": .string(view),
            "aspect": n(aspect), "countedOnly": .bool(data.countedOnly), "byHand": .bool(byHand),
            "reps": .array(reps), "frames": .array(rows),
        ])
    }
}

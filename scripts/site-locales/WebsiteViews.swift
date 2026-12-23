import SwiftUI
import XCTest
@testable import Aurin

/// Installed only by the website workflow: the app's own views where its demo cannot show what the homepage needs,
/// at the size of the other website screens. The demo has no account to ask the coach with, so the conversation is
/// given to the chat screen; Today's cards are taken without the tab bar that covers them.
@MainActor
final class WebsiteViews: XCTestCase {
    private struct Words {
        let question, answer, looked, checked, wish, plan, ride: String
    }

    func testViews() throws {
        let env = ProcessInfo.processInfo.environment
        let root = URL(fileURLWithPath: try XCTUnwrap(env["SITE_ROOT"]))
        let words = [
            "en": Words(question: "Why upper body tonight and not legs?",
                        answer: "Your legs already did 8.2 km this morning and Saturday is the long run.\n\n**Upper body tonight lets the legs come back by Saturday.**",
                        looked: "Looked at this morning's run and your week", checked: "Checked it against your plan",
                        wish: "Can you put an easy ride on Friday?",
                        plan: "Friday works. **An easy 90 minutes keeps Saturday's long run fresh.**", ride: "Endurance ride Z2"),
            "cs": Words(question: "Proč dnes večer horní část těla a ne nohy?",
                        answer: "Nohy mají z rána 8,2 km a v sobotu tě čeká dlouhý běh.\n\n**Když dnes potrénuješ horní část těla, do soboty si odpočinou.**",
                        looked: "Podíval jsem se na ranní běh a celý týden", checked: "Porovnal jsem to s plánem",
                        wish: "Dáš mi na pátek lehkou jízdu?",
                        plan: "Pátek se hodí. **Lehkých 90 minut ti sobotní dlouhý běh nepokazí.**", ride: "Vytrvalostní jízda Z2")
        ]
        defer {
            L10n.setLanguage("cs")
            UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        for locale in try XCTUnwrap(env["SITE_LOCALES"]).split(separator: " ") {
            let lang = String(locale.prefix(2)), word = try XCTUnwrap(words[lang])
            L10n.setLanguage(lang)
            let model = AppModel(demo: true)
            func step(_ minutes: Int, _ percent: Int) -> String {
                #"{"repeats":1,"steps":[{"durationSeconds":\#(minutes * 60),"percentLow":\#(percent - 3),"percentHigh":\#(percent + 3)}]}"#
            }
            let card = #"{"type":"workout","date":"2026-10-09","sport":"ride","minutes":90,"kind":"endurance","draftId":1,"reason":"","preview":{"workout":{"id":"ride-z2-90","name":"\#(word.ride)","primary_system":"endurance","duration_minutes":90,"environment":"outdoor","steps":[\#(step(10, 55)),\#(step(70, 68)),\#(step(10, 50))]}}}"#
            let result = try JSONDecoder().decode(AssistantResult.self, from: Data(#"{"status":"ok","answer":"","chatId":1,"actions":[\#(card)]}"#.utf8))
            var answer = CoachView.Bubble(mine: false, text: word.answer)
            answer.answeredIn = 6
            answer.steps = [CoachStep(id: "a", icon: "figure.run", title: word.looked, text: nil, status: "done", view: nil),
                            CoachStep(id: "b", icon: "checkmark", title: word.checked, text: nil, status: "done", view: nil)]
            var plan = CoachView.Bubble(mine: false, text: word.plan)
            plan.actions = try XCTUnwrap(result.actions)
            let folder = root.appendingPathComponent(lang)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for (suffix, scheme) in [("", ColorScheme.light), ("-dark", ColorScheme.dark)] {
                func shot<V: View>(_ name: String, _ view: V) throws {
                    let screen = view.environment(model).environment(\.locale, L10n.locale)
                        .frame(width: 402, height: 874)
                        .background { ScreenBackground(glow: Palette.Glow.today) }
                        .environment(\.colorScheme, scheme)
                    try picture(screen, scheme).write(to: folder.appendingPathComponent(name + suffix + ".png"))
                }
                try shot("coach", CoachView(preview: [CoachView.Bubble(mine: true, text: word.question), answer,
                                                      CoachView.Bubble(mine: true, text: word.wish), plan]))
                try shot("today-cards", ScrollView { TodayContent(today: DemoData.today).padding(.top, 64) }.scrollIndicators(.hidden))
            }
        }
    }

    /// Drawn from a window of the test host, as in SnapshotTests, in 1206 × 2622 pixels.
    private func picture<V: View>(_ view: V, _ scheme: ColorScheme) throws -> Data {
        let size = CGSize(width: 402, height: 874)
        let controller = UIHostingController(rootView: view)
        controller.safeAreaRegions = []
        controller.overrideUserInterfaceStyle = scheme == .dark ? .dark : .light
        let window = UIWindow(windowScene: try XCTUnwrap(ProStore.anchorScene()))
        window.frame = CGRect(origin: .zero, size: size)
        window.rootViewController = controller
        window.isHidden = false
        defer {
            window.isHidden = true
            window.rootViewController = nil
        }
        controller.view.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(1))
        controller.view.layoutIfNeeded()
        let format = UIGraphicsImageRendererFormat()
        format.scale = 3
        let image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            _ = controller.view.drawHierarchy(in: CGRect(origin: .zero, size: size), afterScreenUpdates: true)
        }
        return try XCTUnwrap(image.pngData())
    }
}

import CoreSpotlight
import SwiftUI

@main
struct AurinApp: App {
    /// The APNs device token for the morning readiness push (PushRegistration.swift).
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    // "-demo" (Xcode scheme or `simctl launch … -demo`) starts with sample data.
    @State private var model = AppModel(demo: ProcessInfo.processInfo.arguments.contains("-demo"))
    /// Settings → Vzhled: "system", "light" or "dark".
    @AppStorage("appearance") private var appearance = "system"
    /// Settings → Jazyk: "cs" or "en"; the phone's language until it is chosen.
    @AppStorage(L10n.key) private var language = L10n.defaultLanguage

    init() {
        // Before any screen reads them (WatchShared/ExerciseRenames.swift).
        ExerciseName.moveKeptChoices()
        // Začít posilovnu in Control Center or on the Lock Screen (Shared/AurinControls.swift).
        ControlInbox.startGym = { QuickActions.shared.pick = QuickActions.Pick(id: "liveGym") }
        AurinTips.configure()
        DrinkPrefs.settle()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .keyboardRule()
                // aurin://open/sleep from the home-screen widgets.
                .onOpenURL { model.handle($0) }
                // A planned session found in Spotlight (AurinSpotlight.swift).
                .onContinueUserActivity(CSSearchableItemActionType) { activity in
                    guard let id = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return }
                    model.openPlanned(id)
                }
                // A gym Live Activity left from before the app closed has no screen behind it,
                // unless the workout goes on (iOS closed the app mid-workout): then it is taken up again.
                .task {
                    if !LiveWorkout.resumable { GymLiveActivity.endOrphans() }
                    AppIconChoice.dropRemoved()
                    // Files an app that ended left in tmp: the data export, shared pictures, replies to the coach.
                    Task.detached(priority: .utility) {
                        APIClient.removeExports()
                        AccountFiles.removeTemporary()
                        CoachReplyUpload.sweep(olderThan: 2 * CoachReplyUpload.resourceLimit)
                    }
                    // Read before any sign-in, so the offer waits for the next start.
                    _ = PasskeyOfferLater.due
                    // No leftover alarm; the one from an older version is set again (SystemAlarm.swift).
                    await SystemAlarm.upgrade(api: model.demo ? nil : model.api)
                }
                // Aurin Pro: renewals and codes redeemed in the App Store reach the server (ProStore.swift).
                .task { ProStore.shared.start(api: model.demo ? nil : model.api) }
                .tint(Palette.ink)
                // Every switch in the app, also the ones without their own style.
                .toggleStyle(AurinToggleStyle())
                .preferredColorScheme(appearance == "light" ? .light : appearance == "dark" ? .dark : nil)
                .environment(\.locale, L10n.locale)
                // Texts from variables are translated when drawn, so a new language redraws everything.
                .id(language)
        }
    }
}

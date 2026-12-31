import AuthenticationServices
import Foundation
import SwiftUI
import UserNotifications

// Signing in and out: the profile setup, the account this phone keeps things
// for, and what a sign-out drops (AccountScope, AccountCaches, WriteQueue).
extension AppModel {
    /// Whether the profile setup (GET /app/api/onboarding) still waits; asked
    /// once per sign-in, remembered after it is done.
    func checkSetup() async {
        guard !demo, phase == .signedIn else { setupChecked = true; return }
        // An answer for an account signed out meanwhile changes nothing (the Gemini review).
        let account = scope
        defer { if stillSignedIn(account) { setupChecked = true } }
        // An account set up before the health-data consent still has to give it.
        // A new account asks both at once (one wait instead of two).
        let fresh = !UserDefaults.standard.bool(forKey: Self.setupDoneKey)
        async let completed: Bool? = fresh ? (try? await api.onboardingCompleted()) : nil
        let state = try? await api.healthConsentState()
        guard stillSignedIn(account) else { return }
        // Paused on the server (here or on another device): the paused screen instead.
        if let state { notePaused(state.paused) }
        if let state { Self.healthConsentGiven = !state.needed && !state.paused }
        if healthPaused { needsSetup = resumingHealth; return }
        let consent = state?.needed ?? false
        if UserDefaults.standard.bool(forKey: Self.setupDoneKey) {
            if consent { needsSetup = true }
            return
        }
        if let done = await completed, stillSignedIn(account) {
            needsSetup = !done || consent
            if done { UserDefaults.standard.set(true, forKey: Self.setupDoneKey) }
        }
    }

    /// loaded: Today was loaded under the setup's last animation (SetupBuildToday).
    func finishSetup(loaded: Bool = false) async {
        UserDefaults.standard.set(true, forKey: Self.setupDoneKey)
        // After the setup's animation everything but the background has gone:
        // the cover goes without sliding (a transaction alone still slid it,
        // Petr's recording 2026-12-10) and Today fades in (RootView).
        if loaded { UIView.setAnimationsEnabled(false) }
        // The setup always ends on Today, also when gone through again from Settings (TF 676).
        if loaded { tab = .today }
        needsSetup = false
        if loaded {
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(500))
                UIView.setAnimationsEnabled(true)
            }
        }
        if resumingHealth { healthResumed() }
        if !loaded || today == nil { await refresh() }
        await refreshFood()
        await refreshHealth()
    }

    nonisolated static let setupDoneKey = "setupDone"
    nonisolated static let healthConsentKey = "healthConsentGiven"

    /// Whether this account gave the consent to health data, as the server last
    /// said (checkSetup, recheckConsent, the setup's consent page). Until the
    /// server said so nothing is read from Apple Health and sent
    /// (AppleHealth.run, GDPR art. 9(2)(a)).
    nonisolated static var healthConsentGiven: Bool {
        get { UserDefaults.standard.bool(forKey: healthConsentKey) }
        set { UserDefaults.standard.set(newValue, forKey: healthConsentKey) }
    }

    /// The consent not known yet (the first check had no signal): asked again
    /// before a sync, so Apple Health does not stay off for the whole session.
    func recheckConsent() async {
        guard !demo, phase == .signedIn, !Self.healthConsentGiven,
              let state = try? await api.healthConsentState() else { return }
        Self.healthConsentGiven = !state.needed && !state.paused
    }
    nonisolated static let accountInitialKey = "accountInitial"

    /// The account's name and e-mail for Profil, and the first letter of the
    /// name for the settings button while there is no photo.
    /// account: already fetched (signing in), so it is not asked for twice.
    func loadAccountInitial(_ known: (name: String?, email: String?, id: Int?)? = nil) async {
        guard !demo, phase == .signedIn else { return }
        var account = known
        if account == nil { account = try? await api.account() }
        guard let account else { return }
        let late = Self.accountUnconfirmed
        if late { checkAccount(account) }
        let defaults = UserDefaults.standard
        defaults.set(account.name, forKey: AvatarStore.nameKey)
        defaults.set(account.email, forKey: AvatarStore.emailKey)
        if let id = account.id {
            defaults.set(id, forKey: AvatarStore.idKey)
            // Water from the widget and Siri is written for this account.
            PendingDrinks.account = id
            // Its own switches for writing to Apple Health on this iPhone.
            AppleHealthExport.shared.reloadPrefs()
        }
        // Another account's settings went only now: this one's own come back.
        if late { await SettingsBackup.restore(api: api) }
        let shown = defaults.string(forKey: Self.displayNameKey)?.nilIfBlank ?? account.name ?? account.email
        if let first = shown?.trimmingCharacters(in: .whitespaces).first {
            defaults.set(String(first).uppercased(), forKey: Self.accountInitialKey)
        }
        // The photo the account keeps on the server, or this phone's going up.
        await AvatarStore.sync(api: api)
    }

    /// The name the user typed in Profil (kept in the profile on the server too).
    nonisolated static let displayNameKey = "displayName"

    func signIn() async {
        signingInWith = .google
        defer { signingInWith = nil }
        do {
            await api.endLeftSession()
            try await auth.signIn()
            await signedIn()
            await refresh()
        } catch is CancellationError {
            // The user closed the sign-in sheet.
        } catch {
            errorMessage = error.localizedDescription
            notInvited = error as? APIError == .notInvited(error.localizedDescription)
        }
    }

    /// Signs in with what Sign in with Apple returned; nonce is the raw value
    /// whose hash went into the request.
    func signIn(apple credential: ASAuthorizationAppleIDCredential, nonce: String) async {
        guard let tokenData = credential.identityToken, let token = String(data: tokenData, encoding: .utf8) else {
            errorMessage = L10n.tr("Apple nevrátil identitu účtu. Zkus to znovu.")
            return
        }
        signingInWith = .apple
        defer { signingInWith = nil }
        let code = credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
        let name = credential.fullName.map { PersonNameComponentsFormatter().string(from: $0) }
        do {
            await api.endLeftSession()
            try await api.appleLogin(identityToken: token, authorizationCode: code, nonce: nonce, name: name)
            await signedIn()
            await refresh()
        } catch {
            errorMessage = error.localizedDescription
            notInvited = error as? APIError == .notInvited(error.localizedDescription)
        }
    }

    /// Signs in with the code from the e-mail. The first time on this phone
    /// the app offers a passkey ("Příště přes Face ID") the next time it opens
    /// (PasskeyOfferLater), not between the sign-in and the setup.
    func signIn(email: String, code: String) async throws {
        await api.endLeftSession()
        try await api.verifyEmailLogin(email: email, code: code)
        if ServerChoice.current.passkeys && !PasskeyService.mayHaveOne { PasskeyOfferLater.note() }
        await signedIn()
        await refresh()
    }

    /// Signs in with a passkey of this phone (Data/Passkeys.swift). Throws
    /// CancellationError when the sheet was closed; any other error means the
    /// e-mail code is the way in.
    func signInWithPasskey() async throws {
        signingInWith = .passkey
        defer { signingInWith = nil }
        await api.endLeftSession()
        try await passkeys.signIn(api: api)
        await signedIn()
        await refresh()
    }

    /// After either sign-in: no sample data left on screen, and what an expired
    /// session left behind (writes waiting for signal, the photo, Apple Health)
    /// is kept only for the same account. That is settled before the screens
    /// load; when the account cannot be asked, nothing of it goes out until it can.
    private func signedIn() async {
        if demo {
            today = nil; training = nil; trainingPlans = nil; health = nil; food = nil
            calendar = [:]
            dayValues = [:]
            demo = false
        }
        errorMessage = nil
        notInvited = false
        let defaults = UserDefaults.standard
        if defaults.string(forKey: AvatarStore.emailKey) != nil { defaults.set(true, forKey: Self.accountUncheckedKey) }
        defaults.set(Date(), forKey: Self.signedInAtKey)
        let account = try? await api.account()
        if let account { checkAccount(account) }
        phase = .signedIn
        // Whether the setup and its consent are owed, asked at once: the setup's first
        // page waited for the photo and the kept settings before (Petr, TF 675).
        async let setup: Void = checkSetup()
        await loadAccountInitial(account)
        // The settings this account kept (a new install, another account before).
        await SettingsBackup.restore(api: api)
        // Back in the account that read Apple Health before signing out.
        if !Self.accountUnconfirmed {
            await AppleHealth.shared.resume(account: defaults.string(forKey: AvatarStore.emailKey), api: api)
        }
        await setup
        // The morning readiness push for this account (PushRegistration.swift).
        await PushRegistration.refresh(api: api)
        // A TestFlight build or the App Store one, for this account's AI limits (ProStore.swift).
        await ProStore.shared.reportInstall()
        // A Pro bought from the App Store page before signing in (ProStore.swift).
        // This account's Pro (forgetAccount cleared the last one's).
        await ProStore.shared.refresh()
        await ProStore.shared.sendUnfinished()
        await ProStore.shared.resumePendingPurchase()
    }

    /// Signed in, but not yet known whether to the account this phone kept things
    /// for (GET /app/api/me failed): its waiting writes and Apple Health wait.
    nonisolated static let accountUncheckedKey = "accountUnchecked"
    /// When someone last signed in here: a workout begun since is theirs (checkAccount).
    nonisolated static let signedInAtKey = "signedInAt"
    nonisolated static var accountUnconfirmed: Bool { UserDefaults.standard.bool(forKey: accountUncheckedKey) }

    /// The one place that decides about what the last account left on this
    /// phone: another account's writes, photo, saved screens, gym day, settings, cycle,
    /// pill and Apple Health go (it turns Apple Health on itself); the same keeps them.
    func checkAccount(_ account: (name: String?, email: String?, id: Int?)) {
        let defaults = UserDefaults.standard
        defaults.removeObject(forKey: Self.accountUncheckedKey)
        // The photo outlasts a sign-out, so it is checked against its own account.
        AvatarStore.keep(forId: account.id, email: account.email)
        guard Self.anotherAccount(id: account.id, email: account.email, defaults: defaults) else { return }
        AvatarStore.remove()
        AccountCaches.forget()
        AccountFiles.removeTemporary()
        clearScreens()
        // Confirmed only later: the one signed in may already be training.
        let begun = LiveWorkout.shared.start ?? LiveWorkout.Checkpoint.load()?.start
        let since = defaults.object(forKey: Self.signedInAtKey) as? Date
        forgetOwner(keepWorkout: Self.workoutIsNew(begun: begun, signedIn: since))
    }

    nonisolated static func workoutIsNew(begun: Date?, signedIn: Date?) -> Bool {
        guard let begun, let signedIn else { return false }
        return begun > signedIn
    }

    /// What the next account on this phone must not find, send or resume:
    /// signing out and signing in as someone else after an expired session.
    private func forgetOwner(keepWorkout: Bool = false) {
        // Waiting writes belong to this account; the next one must not send them.
        writes.clear()
        // Apple Health was allowed for this account, not the next one.
        AppleHealth.shared.pause()
        AccountCaches.forgetOwner()
        forgetAccountData()
        forgetAlarmAndCalendar()
        forgetGymDay(keepWorkout: keepWorkout)
        // The next account looks for its own kept settings.
        SettingsBackup.forget()
        for key in [Self.displayNameKey, "coach.defaultGhost", "coach.followUpsOn", "coach.stepsOpen",
                    JournalSwitch.sexKey, JournalSwitch.sexHistoryKey, WorkoutCoachChat.key, MissedPillCard.snoozedKey, DrinkGoalRule.storageKey,
                    "training.ownPaceClosed", "training.planPicture"] { UserDefaults.standard.removeObject(forKey: key) }
        PendingDrinks.account = nil
    }

    /// The alarms and the calendar's workouts were the last account's: they
    /// stop ringing and leave the calendar (signing out, deleting, another account).
    private func forgetAlarmAndCalendar() {
        SystemAlarm.forget()
        CalendarTime.shared.forget()
    }

    /// The tabs' data of the account that left.
    func clearScreens() {
        todayScreen.clear()
        foodScreen.clear()
        healthScreen.clear()
        trainingScreen.clear()
        calendar = [:]
        dayValues = [:]
        fetched = [:]
    }

    /// What follows the account and has no sense for the next one.
    func forgetAccountData() {
        WeekTarget.keep("")
        weekBehind = false
        cycle = nil
        cycleHealthSynced = false
        cycleConsentAsk = false
        cycleConsentAsked = false
        Reminders.forgetPill()
        AppleHealthExport.shared.reset()
        // "Nahlásit problém" sends only this account's errors and requests (Astra check of 677).
        ErrorLog.clear()
        RequestTrail.clear()
    }

    /// Someone else than the account this phone kept things for: neither the
    /// same e-mail nor the same account id. The id stays when the e-mail is
    /// changed in Settings → Účet, so the other devices, signed out by the
    /// change, keep their waiting writes and the photo when they sign in again.
    nonisolated static func anotherAccount(id: Int?, email: String?, defaults: UserDefaults) -> Bool {
        guard let previous = defaults.string(forKey: AvatarStore.emailKey), email != previous else { return false }
        if let id, defaults.object(forKey: AvatarStore.idKey) != nil, defaults.integer(forKey: AvatarStore.idKey) == id { return false }
        return true
    }


    /// Settings → "Odhlásit se": ends the session on the server as well.
    func logout() async {
        if !demo {
            // Writes still waiting (a meal saved offline) go out while the
            // session works; signOut() drops what is left (Astra check of 677).
            await writes.send()
            // A setting changed just before: it goes out only when leaving the app, and signOut() forgets it.
            await SettingsBackup.send(api: api)
            // While the session still works: no more pushes to this phone.
            if !(await PushRegistration.unregister(api: api)) { PushRegistration.leavePushService() }
            await api.logout()
        }
        signOut()
    }

    /// expired: the session ran out (401), not "Odhlásit se". Writes waiting
    /// for signal, the photo and the account's name stay until the next
    /// sign-in shows whether it is the same account (signedIn()).
    func signOut(expired: Bool = false) {
        if !demo { UserDefaults.standard.set(true, forKey: LoginView.returningKey) }
        api.signOut()
        // The session ran out, so the server cannot be asked to drop this phone's
        // token: the phone leaves Apple's push service and the morning pushes stop
        // reaching the lock screen. The next sign-in registers again.
        if expired { PushRegistration.leavePushService() }
        clearLocal(expired: expired)
    }

    /// Nastavení → Testování → Server: the other server, with its own account
    /// data and sign-in. What the screens and the outbox hold belongs to the
    /// old server; both sessions stay, so switching back needs no sign-in.
    /// Apple Health reads only for the account that connected it on that server
    /// (AppleHealth.ownerKey): it stops here and the sign-in there resumes it.
    func switchServer(to choice: ServerChoice) async {
        guard !demo, choice != ServerChoice.current else { return }
        if phase == .signedIn {
            await PushRegistration.unregister(api: api)
            // As in logout(): another account on the other server forgets them here.
            await SettingsBackup.send(api: api)
        }
        ServerChoice.current = choice
        AppleHealth.shared.serverChanged()
        clearLocal(expired: true)
        forgetGymDay()
        AccountCaches.forgetOwner()
        writes.clear()
        if api.hasSession {
            await signedIn()
            await refresh()
        }
    }

    /// What the screens, caches, widgets, the watch and the reminders hold of the
    /// account's data (signing out, pausing health data: AppModel+HealthPause).
    func forgetShownData() {
        // What is still loading belongs to this sign-in: it stops, and what
        // comes back anyway is dropped (stillSignedIn, SnapshotCache.generation).
        scope.end()
        scope = AccountScope()
        dropRefresh()
        AccountCaches.forget()
        pendingFoods = []
        pendingPhotos = [:]
        foodReady = nil
        // Files the account left in tmp: its data export, shared pictures and replies to the coach.
        APIClient.removeExports()
        AccountFiles.removeTemporary()
        CoachReplyUpload.sweep()
        Reminders.cancelAll()
        WidgetBridge.clear()
        clearScreens()
        paths = [:]
        trainingPlans = nil
        tab = .today
        selectedDate = nil
        athleteStatus = nil
        muscleFatigue = nil
        musclesAt = nil
        pastStrain = [:]
        weekRecalc = nil
        cycleMonths = [:]
        nightDetails = [:]
        patterns = nil
        patternsDay = nil
    }

    /// The gym's day on this phone belongs to the account: the kept proposal,
    /// the swaps, the day's parts and cardio showed the Live account's workout
    /// on staging (636 check). Not on an expired session: the same account
    /// signs in again mid-workout.
    private func forgetGymDay(keepWorkout: Bool = false) {
        GymKeptProposal.clear()
        for key in ["gym.swaps", GymDayParts.storageKey, StretchingCard.doneKey, SportRoutineLog.key, GymCardioLog.storageKey, GeoPlace.recentKey, CardioZone.key] { UserDefaults.standard.removeObject(forKey: key) }
        // The workout bar and the running workout (its checkpoint) were this
        // account's: the next one on this phone must not see or resume them.
        guard !keepWorkout else { return }
        for key in [TrainingModeView.spotKey, GymPlanned.key] { UserDefaults.standard.removeObject(forKey: key) }
        minimizedGym = nil
        // A workout iOS closed the app in still runs in Apple Health, unknown to this run of the app.
        let closed = LiveWorkout.shared.start == nil
        LiveWorkout.shared.reset()
        if closed { LiveWorkout.shared.endOrphanedSession() }
        // Its exercises and weights leave the lock screen as well.
        GymActivityInbox.handler = nil
        GymLiveActivity.end(all: true)
    }

    private func clearLocal(expired: Bool) {
        forgetShownData()

        // The next account's purchases carry its own appAccountToken.
        ProStore.shared.forgetAccount()
        ProSettingsStatus.last = nil
        if expired {
            // The writes wait for the next sign-in, which shows whether it is the same account.
            writes.forgetSent()
            // So does Apple Health: until then its observers send nothing (signedIn, resume).
            AppleHealth.shared.hold()
            if UserDefaults.standard.string(forKey: AvatarStore.emailKey) != nil { UserDefaults.standard.set(true, forKey: Self.accountUncheckedKey) }
        } else {
            forgetOwner()
            for key in [AvatarStore.nameKey, AvatarStore.emailKey, AvatarStore.idKey, Self.accountUncheckedKey] { UserDefaults.standard.removeObject(forKey: key) }
            // The photo stays for this account's next sign-in (AvatarStore.keep).
        }
        notice = nil
        // The account's notifications already on the lock screen go too: their
        // texts and their Odpovědět / Potvrdit belong to it, not the next account.
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        // The next sign-in sends the push token again for its own account.
        PushRegistration.forget()
        UserDefaults.standard.removeObject(forKey: Self.setupDoneKey)
        UserDefaults.standard.removeObject(forKey: Self.healthConsentKey)
        UserDefaults.standard.removeObject(forKey: Self.accountInitialKey)
        coachLocked = false
        needsSetup = false
        setupChecked = false
        // The next sign-in asks the server whether its health data is paused.
        resumingHealth = false
        healthPaused = false
        UserDefaults.standard.removeObject(forKey: Self.healthPausedKey)
        aiOff = false
        aiConsentLoaded = false
        UserDefaults.standard.removeObject(forKey: Self.aiOffKey)
        passkeyOffer = false
        PasskeyOfferLater.forget()
        FirstDays.forget()
        FinishSetup.forget()
        SetupProOffer.pending = false
        offline = false
        demo = false
        phase = .signedOut
    }
}

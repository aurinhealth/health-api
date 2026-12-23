import Foundation
import WatchKit
import WatchConnectivity

/// The alarm on the watch: the wake times come from the iPhone
/// (WatchSnapshot.Alarm); when "Wake me on the watch" is on, the next one is
/// a smart alarm session (WKExtendedRuntimeSession) that taps the wrist until
/// Stop or Snooze. watchOS starts such a session only while the app is open,
/// so it is set again each time the app opens and after each alarm.
@MainActor
final class WatchAlarm: NSObject, ObservableObject {
    static let shared = WatchAlarm()

    private static let onKey = "alarmOnWatch"
    private static let hapticKey = "alarmHaptic"
    private static let snooze: TimeInterval = 9 * 60

    @Published var onWatch: Bool = UserDefaults.standard.bool(forKey: WatchAlarm.onKey) {
        didSet {
            UserDefaults.standard.set(onWatch, forKey: Self.onKey)
            if !quiet { tellPhone() }
            schedule()
        }
    }
    /// Set from the iPhone: no message back.
    private var quiet = false
    /// gentle, rising or strong.
    @Published var haptic: String = UserDefaults.standard.string(forKey: WatchAlarm.hapticKey) ?? "rising" {
        didSet { UserDefaults.standard.set(haptic, forKey: Self.hapticKey) }
    }
    /// The alarm rings now (AlarmRinging on the screen).
    @Published private(set) var ringing = false
    /// Snoozed: when it rings again, for the Snoozed screen (watch concept 08).
    @Published private(set) var snoozedUntil: Date?
    @Published private(set) var next: Date?
    /// When the snooze rings. Not `snoozedUntil`: that one goes when the Snoozed screen closes.
    private var snoozeAt: Date?

    private var session: WKExtendedRuntimeSession?

    /// The wake time of a morning ("2026-10-28").
    static func wake(on morning: String, _ alarm: WatchSnapshot.Alarm) -> String? {
        W.day(morning).flatMap { alarm.wake(on: $0) }
    }

    /// A morning of the weekend alarm: Saturday and Sunday, or the days chosen on the iPhone.
    static func weekend(_ morning: String) -> Bool {
        guard let day = W.day(morning) else { return false }
        return (WatchStore.shared.snapshot?.alarm ?? WatchSnapshot.Alarm()).weekendMorning(day)
    }

    /// Sets the session for the next wake time, or takes it away.
    func schedule(at date: Date? = nil) {
        guard !ringing else { return }
        let when = date ?? WatchSnapshot.Alarm.next(WatchStore.shared.snapshot?.alarm, snoozed: snoozeAt)
        guard onWatch, let when else {
            snoozeAt = nil
            session?.invalidate()
            session = nil
            next = nil
            return
        }
        if let session, next == when, session.state == .scheduled || session.state == .running { return }
        session?.invalidate()
        let fresh = WKExtendedRuntimeSession()
        fresh.delegate = self
        fresh.start(at: when)
        session = fresh
        next = when
    }

    /// The iPhone signed out: the last account's alarm no longer rings here.
    func signedOut() {
        snoozeAt = nil
        snoozedUntil = nil
        schedule()
    }

    func stop() {
        let wasRinging = ringing
        session?.invalidate()
        session = nil
        ringing = false
        let wasSnoozed = snoozedUntil != nil
        snoozedUntil = nil
        snoozeAt = nil
        next = nil
        schedule()
        if wasRinging || wasSnoozed { tellPhone([WatchSnapshot.alarmStoppedKey: true]) }
    }

    func snoozeNow() {
        session?.invalidate()
        session = nil
        ringing = false
        let until = Date().addingTimeInterval(Self.snooze)
        snoozedUntil = until
        snoozeAt = until
        schedule(at: until)
        tellPhone([WatchSnapshot.alarmSnoozedKey: until])
    }

    /// The Snoozed screen closed: the alarm still rings again.
    func hideSnoozed() { snoozedUntil = nil }

    /// Settings → Apple Watch → Rings on, changed on the iPhone.
    func fromPhone(_ on: Bool) {
        guard onWatch != on else { return }
        quiet = true
        onWatch = on
        quiet = false
    }

    /// A wake time moved by the crown, saved on the iPhone; shown at once.
    func move(wake: String, scope: String, evening: String?) async -> Bool {
        guard WCSession.isSupported() else { return false }
        let phone = WCSession.default
        guard phone.activationState == .activated, phone.isReachable,
              let data = WatchSnapshot.AlarmChange(wake: wake, scope: scope, evening: evening).encoded() else { return false }
        let ok = await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
            phone.sendMessage([WatchSnapshot.AlarmChange.key: data], replyHandler: { reply in
                done.resume(returning: reply["ok"] as? Bool ?? false)
            }, errorHandler: { _ in done.resume(returning: false) })
        }
        guard ok else { return false }
        WatchStore.shared.moveAlarm(wake: wake, scope: scope)
        schedule()
        return true
    }

    private func ring(_ running: WKExtendedRuntimeSession) {
        snoozedUntil = nil
        snoozeAt = nil
        ringing = true
        let taps = Self.taps(haptic)
        let count = TapCount()
        running.notifyUser(hapticType: taps[0]) { pointer in
            count.value += 1
            pointer.pointee = taps[min(count.value, taps.count - 1)]
            return 2
        }
    }

    /// The taps in turn, the last one repeated: Rising starts with a click and
    /// gets stronger every two taps, the others stay the same.
    static func taps(_ haptic: String) -> [WKHapticType] {
        switch haptic {
        case "gentle": [.click]
        case "strong": [.failure]
        default: [.click, .click, .directionUp, .directionUp, .notification, .notification, .failure]
        }
    }

    private final class TapCount: @unchecked Sendable { var value = 0 }

    /// Rings on the watch or not, stopped or snoozed: the iPhone keeps its
    /// backup alarm five minutes after the watch's (WatchAlarmBridge).
    private func tellPhone(_ about: [String: Any]? = nil) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { return }
        let message: [String: Any] = about ?? [WatchSnapshot.alarmOnWatchKey: onWatch]
        if session.isReachable {
            session.sendMessage(message, replyHandler: { _ in }, errorHandler: nil)
        } else {
            session.transferUserInfo(message)
        }
    }
}

extension WatchAlarm: WKExtendedRuntimeSessionDelegate {
    nonisolated func extendedRuntimeSessionDidStart(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        Task { @MainActor in WatchAlarm.shared.ring(extendedRuntimeSession) }
    }

    nonisolated func extendedRuntimeSessionWillExpire(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        Task { @MainActor in WatchAlarm.shared.stop() }
    }

    nonisolated func extendedRuntimeSession(_ extendedRuntimeSession: WKExtendedRuntimeSession,
                                            didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason, error: Error?) {
        Task { @MainActor in
            let alarm = WatchAlarm.shared
            guard alarm.session === extendedRuntimeSession else { return }
            alarm.session = nil
            if reason != .none { alarm.ringing = false }
        }
    }
}

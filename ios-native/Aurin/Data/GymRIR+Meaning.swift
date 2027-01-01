import Foundation

/// GymRIR itself is in WatchShared, the watch rates by it too.
extension GymRIR {
    /// "2 more reps": what the number means, in the menu.
    static func meaning(_ rir: Int) -> String {
        switch rir {
        case ...0: return L10n.pick("Už žádné opakování", "No more reps")
        case 1: return L10n.pick("Ještě 1 opakování", "1 more rep")
        case 2: return L10n.pick("Ještě 2 opakování", "2 more reps")
        case 3: return L10n.pick("Ještě 3 opakování", "3 more reps")
        default: return L10n.pick("Ještě 4 a více opakování", "4 or more reps")
        }
    }
}

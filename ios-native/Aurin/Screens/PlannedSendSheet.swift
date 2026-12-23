import SwiftUI
import UIKit
import WorkoutKit

// MARK: - "Odeslat do" on a planned ride or run

/// Where a planned workout went (src/planned-send.js): Wahoo and Intervals.icu
/// as connected, each sent, on its way, failed or not sent.
struct PlannedDestinations: Decodable {
    struct Destination: Decodable, Identifiable {
        let id: String
        /// sent, sending, failed, notSent, or origin (the plan came from that calendar).
        let status: String
        let at: String?
    }
    let destinations: [Destination]
    let sent: Bool?
    let message: String?
}

extension APIClient {
    func plannedDestinations(eventId: String) async throws -> PlannedDestinations {
        try await get("/app/api/planned/destinations?id=" + Self.query(eventId))
    }

    func sendPlanned(eventId: String, destination: String) async throws -> PlannedDestinations {
        try await send("/app/api/planned/send", method: "POST",
                       body: ["eventId": JSONValue.string(eventId), "destination": .string(destination)], timeout: 40)
    }

    /// The planned workout as a file: "zwo" (Zwift, MyWhoosh; rides and runs)
    /// or "fit" (Garmin, Wahoo, Karoo, COROS; rides, runs and swims).
    func plannedFile(eventId: String, format: String) async throws -> Data {
        try await getData("/app/api/my-workouts/from-planned.\(format)?id=" + Self.query(eventId))
    }
}

/// "Odeslat do": opens the places a planned ride or run can go.
struct SendToButton: View {
    let workout: PlannedWorkout.Workout
    let session: WeekSession
    @State private var showing = false

    var body: some View {
        Button { showing = true } label: {
            Label("Odeslat do", systemImage: "paperplane")
                .font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                .frame(maxWidth: .infinity).frame(height: 46)
                .overlay { Capsule().stroke(Palette.ink.opacity(0.2), lineWidth: 1) }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .sheet(isPresented: $showing) { PlannedSendSheet(workout: workout, session: session) }
    }
}

/// Wahoo and Intervals.icu with their status and "Odeslat znovu", the Apple
/// Watch (the system's preview adds it to the Workout app) and "Export to":
/// the .zwo (ride, run) and .fit (ride, run, swim) file through the share sheet. Only places Aurin can really send to.
struct PlannedSendSheet: View {
    @Environment(AppModel.self) private var model
    let workout: PlannedWorkout.Workout
    let session: WeekSession
    @State private var destinations: [PlannedDestinations.Destination]?
    @State private var sending: String?
    @State private var error: String?
    @State private var watchPlan: WorkoutPlan?
    @State private var watchShowing = false
    /// The file being made for the share sheet: "zwo" or "fit".
    @State private var sharing: String?
    /// A swim to the watch: in the pool (metres) or in open water (time).
    @State private var openWater = false
    /// Joined to another session of the day (a brick): both legs steady go as
    /// one multisport workout; with intervals, two workouts one after the other.
    @State private var multisport: WorkoutPlan?
    @State private var multisportShowing = false
    @State private var legs: String?
    @State private var twoWorkouts = false
    /// The watch preview was opened and closed.
    @State private var watchOpened = false

    var body: some View {
        VStack(spacing: 0) {
            Text("Odeslat do").font(Typo.bodyStrong).foregroundStyle(Palette.ink).padding(.top, 8).padding(.bottom, 10)
            VStack(spacing: 0) {
                ForEach(destinations ?? []) { d in
                    row(icon: AnyView(IntegrationIcon(id: d.id, size: 36)), name: d.id == "wahoo" ? "Wahoo" : "Intervals.icu",
                        status: statusText(d), statusColor: statusColor(d.status),
                        action: d.status == "origin" ? nil : (d.status == "sent" || d.status == "sending" ? "Odeslat znovu" : d.status == "failed" ? "Odeslat znovu" : "Odeslat"),
                        primary: d.status == "failed" || d.status == "notSent", busy: sending == d.id) { send(d.id) }
                }
                if destinations == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 14)
                }
                if workout.sport == "swim", watchPlan != nil {
                    Picker("Kde", selection: $openWater) {
                        Text("Bazén").tag(false)
                        Text("Volná voda").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .padding(.vertical, 10)
                }
                if let multisport, let legs {
                    row(icon: AnyView(symbol("applewatch")), name: L10n.tr("Apple Watch (multisport)"), status: legs, statusColor: Palette.muted,
                        action: "Přidat", primary: false, busy: false) { multisportShowing = true }
                        .workoutPreview(multisport, isPresented: $multisportShowing)
                } else if let watchPlan {
                    row(icon: AnyView(symbol("applewatch")), name: "Apple Watch",
                        status: twoWorkouts ? L10n.tr("S intervaly: dva tréninky hned po sobě") : L10n.tr("Aplikace Cvičení"), statusColor: Palette.muted,
                        action: watchOpened ? "Přidat znovu" : "Přidat", primary: false, busy: false) { watchShowing = true }
                        .workoutPreview(watchPlan, isPresented: $watchShowing)
                        // The system sheet doesn't say if it was added: after it, Again, never a Sent we can't know (639).
                        .onChange(of: watchShowing) { _, showing in if !showing { watchOpened = true } }
                }
                if let id = session.eventId, ["ride", "run", "swim"].contains(session.sport) {
                    exportRow(id)
                }
                if destinations?.isEmpty == true, watchPlan == nil, !(session.eventId != nil && ["ride", "run", "swim"].contains(session.sport)) {
                    Text("Připoj Wahoo nebo Intervals.icu v Nastavení.").font(Typo.small).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 12)
                }
            }
            if let error {
                Text(error).font(Typo.small).foregroundStyle(Palette.rust).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 22).padding(.top, 14)
        .onChange(of: openWater) { watchPlan = WatchWorkout.plan(workout, title: session.title, openWater: openWater) }
        .presentationDetents([.medium])
        .presentationDragIndicator(.visible)
        .glassSheetBackground()
        .task {
            openWater = workout.environment == "outdoor"
            watchPlan = WatchWorkout.plan(workout, title: session.title, openWater: openWater)
            await joined()
            guard let id = session.eventId else { destinations = []; return }
            destinations = (try? await model.api.plannedDestinations(eventId: id))?.destinations ?? []
        }
    }

    /// The legs this session is joined with (a brick's two, a race's two or
    /// three), with the other legs' steps.
    private func joined() async {
        let chain = PlanLinks.chain(of: session, in: model.training?.sessions ?? [])
        guard chain.count >= 2 else { return }
        var ordered: [PlannedWorkout.Workout] = []
        for leg in chain {
            if leg.id == session.id { ordered.append(workout); continue }
            guard let id = leg.eventId, let other = try? await model.api.plannedWorkout(eventId: id).workout else { return }
            ordered.append(other)
        }
        // A race goes as one workout whatever its steps: the watch times each leg and each change.
        let race = chain.allSatisfy { $0.race == true }
        guard race || ordered.allSatisfy(WatchWorkout.steady) else { twoWorkouts = true; return }
        multisport = WatchWorkout.multisport(ordered, title: chain.map(\.title).joined(separator: " + "))
        legs = L10n.f("Jeden trénink: %@", chain.map { L10n.tr(Self.sportWord($0.sport)) }.joined(separator: ", "))
    }

    private static func sportWord(_ sport: String) -> String {
        switch sport {
        case "ride": return "kolo"
        case "run": return "běh"
        case "swim": return "plavání"
        default: return "trénink"
        }
    }

    private func row(icon: AnyView, name: String, status: String, statusColor: Color, action: String?, primary: Bool, busy: Bool, tap: @escaping () -> Void) -> some View {
        HStack(spacing: 14) {
            icon
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: name).font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Text(verbatim: status).font(Typo.caption).foregroundStyle(statusColor)
            }
            Spacer(minLength: 8)
            if let action {
                Button(action: tap) {
                    ZStack {
                        Text(action).opacity(busy ? 0 : 1)
                        if busy { ProgressView().controlSize(.small).tint(primary ? Palette.onButton : Palette.ink) }
                    }
                    .font(Typo.small.weight(.semibold)).foregroundStyle(primary ? Palette.onButton : Palette.ink)
                    .padding(.horizontal, 14).frame(height: 34)
                    .background(primary ? Palette.button : .clear, in: Capsule())
                    .overlay { Capsule().stroke(Palette.ink.opacity(primary ? 0 : 0.2), lineWidth: 1) }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .disabled(sending != nil || sharing != nil)
            }
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.hairline).frame(height: 1) }
    }

    /// "Export to" with a button per file: .zwo for a ride or run, .fit for all.
    private func exportRow(_ id: String) -> some View {
        let zwo = session.sport == "ride" || session.sport == "run"
        return HStack(spacing: 14) {
            symbol("doc")
            VStack(alignment: .leading, spacing: 2) {
                Text("Exportovat do").font(Typo.bodyStrong).foregroundStyle(Palette.ink)
                Text(verbatim: zwo ? "Garmin, Wahoo, Karoo" : "Garmin, COROS, Wahoo").font(Typo.caption).foregroundStyle(Palette.muted)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            HStack(spacing: 8) {
                if zwo { fileButton(".zwo", format: "zwo", id: id) }
                fileButton(".fit", format: "fit", id: id)
            }
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.hairline).frame(height: 1) }
    }

    private func fileButton(_ label: String, format: String, id: String) -> some View {
        Button { share(id, format: format) } label: {
            ZStack {
                Text(verbatim: label).opacity(sharing == format ? 0 : 1)
                if sharing == format { ProgressView().controlSize(.small).tint(Palette.ink) }
            }
            .font(Typo.small.weight(.semibold)).foregroundStyle(Palette.ink)
            .frame(minWidth: 34).padding(.horizontal, 12).frame(height: 34)
            .overlay { Capsule().stroke(Palette.ink.opacity(0.2), lineWidth: 1) }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(sending != nil || sharing != nil)
        .accessibilityLabel(L10n.f("Exportovat jako %@", label))
    }

    private func symbol(_ name: String) -> some View {
        Image(systemName: name).scaledFont(17, weight: .medium, cap: .denseCap).foregroundStyle(Palette.ink)
            .frame(width: 36, height: 36).background(Palette.card, in: Circle())
    }

    private func statusText(_ d: PlannedDestinations.Destination) -> String {
        switch d.status {
        case "sent": return d.at.flatMap(Self.when).map { L10n.f("Odesláno %@", $0) } ?? L10n.tr("Odesláno")
        case "sending": return L10n.tr("Odesílá se")
        case "failed": return L10n.tr("Nedorazilo")
        case "origin": return L10n.tr("Je v kalendáři Intervals.icu")
        default: return L10n.tr("Neodesláno")
        }
    }

    private func statusColor(_ status: String) -> Color {
        status == "sent" || status == "origin" ? Palette.green : status == "failed" ? Palette.rust : Palette.muted
    }

    /// "dnes 8:12", "včera 18:40", or the date and time.
    static func when(_ iso: String) -> String? {
        guard let date = ISO8601DateFormatter().date(from: iso) else { return nil }
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        let clock = ClockText.format(String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0))
        return Fmt.relativeDay(AppModel.localDate(date), today: AppModel.localDate(Date())) + " " + clock
    }

    private func send(_ destination: String) {
        guard let id = session.eventId else { return }
        Task {
            sending = destination
            error = nil
            defer { sending = nil }
            do {
                let answer = try await model.api.sendPlanned(eventId: id, destination: destination)
                destinations = answer.destinations
                if answer.sent == false { error = answer.message }
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func share(_ id: String, format: String) {
        Task {
            sharing = format
            error = nil
            defer { sharing = nil }
            do {
                let data = try await model.api.plannedFile(eventId: id, format: format)
                let name = session.title.folding(options: .diacriticInsensitive, locale: nil)
                    .components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty }.joined(separator: "-")
                let url = AccountFiles.temporary((name.isEmpty ? "workout" : name) + "." + format)
                try data.write(to: url, options: .atomic)
                present(url)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func present(_ url: URL) {
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        ShareExport.removeWhenDone(url, sheet)
        guard var top = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        sheet.popoverPresentationController?.sourceView = top.view
        top.present(sheet, animated: true)
    }
}

import SwiftUI

/// A card opens into its detail from the place it was tapped, and back returns
/// into it (DESIGN.md, 5 Motion). iOS 18 and later except iOS 26; there, on older
/// systems and with Reduce Motion the system's own push stays.
///
/// Three ways to use it, one for each kind of link:
/// - `RouteLink(route:)`: a whole card that opens an AppRoute,
/// - `RouteButton(route:)`: the same without the press effect, for a row or a part of a card,
/// - `RouteCard(route:) { open in … }`: a card with buttons of its own inside,
/// - `CardLink { page } label: { card }`: a card whose page is not an AppRoute.
///
/// The system cuts the place a page grows from to its rounded shape, also while
/// nothing moves. On a row or a part of a card that shape would cut the letters
/// and rings in its corners, so there it is a little larger: `part: true` on
/// RouteLink and CardLink, the default on RouteButton.
///
/// A page opened by a link, a notification or `AppModel.push` has no card to
/// grow from and slides in as before.
struct CardZoom {
    let tab: AppTab
    let namespace: Namespace.ID
    fileprivate let last: Tap

    /// iOS 26 loses the card after a swipe back, a fault Apple confirmed
    /// (developer.apple.com/forums/thread/807208) and people still see in 26.3.
    static let works = ProcessInfo.processInfo.operatingSystemVersion.majorVersion != 26

    /// The card just tapped. Its page takes it when it opens; the next page starts clean.
    @MainActor final class Tap {
        var route: AppRoute?
        var card: UUID?
        var at = Date.distantPast
    }

    @MainActor func open(_ route: AppRoute, from card: UUID, reduceMotion: Bool, in model: AppModel) {
        // A second tap while the page opens must not push it twice.
        guard last.route != route || Date().timeIntervalSince(last.at) > 0.6 else { return }
        last.route = route
        last.card = route.zooms && !reduceMotion ? card : nil
        last.at = Date()
        model.paths[tab, default: []].append(route)
    }

    /// The card `route` was opened from, nil when it came another way.
    @MainActor func card(for route: AppRoute) -> UUID? { last.route == route ? last.card : nil }

    @MainActor func taken() { last.card = nil }
}

extension EnvironmentValues {
    /// The tab's stack a tapped card pushes to. nil in a stack without a path
    /// of its own (the coach's chat, the week plan's sheet): links there stay plain.
    @Entry var cardZoom: CardZoom?
}

extension AppRoute {
    /// Pages with something typed or built in them slide in: the zoom also
    /// closes a page by dragging it down, too easy to do by mistake there.
    var zooms: Bool {
        switch self {
        case .racePlan, .planPreview, .loseWeight, .trainingFocus, .trainingTime, .mealPlanSetup, .sleepSettings, .householdInvite: return false
        default: return !keepsPlace
        }
    }
}

private struct CardZoomStack: ViewModifier {
    let tab: AppTab
    @Namespace private var namespace
    @State private var last = CardZoom.Tap()

    func body(content: Content) -> some View {
        content.environment(\.cardZoom, CardZoom(tab: tab, namespace: namespace, last: last))
    }
}

/// A stack's destinations, each knowing the card it was opened from.
struct AppRoutes: ViewModifier {
    @Environment(\.cardZoom) private var zoom

    func body(content: Content) -> some View {
        content.navigationDestination(for: AppRoute.self) { ZoomedRoute(route: $0, zoom: zoom) }
    }
}

extension View {
    /// On a tab's NavigationStack: its cards zoom into their pages.
    func cardZoom(_ tab: AppTab) -> some View { modifier(CardZoomStack(tab: tab)) }

    /// The place a page grows from.
    @ViewBuilder func zoomSource(_ id: UUID, in namespace: Namespace.ID?, part: Bool = false) -> some View {
        if #available(iOS 18.0, *), CardZoom.works, let namespace {
            padding(part ? 10 : 0)
                .matchedTransitionSource(id: id, in: namespace) { $0.clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous)) }
                .padding(part ? -10 : 0)
        } else {
            self
        }
    }

    /// The page that grows from the card `id`; nil keeps the system's push.
    @ViewBuilder func zoomsFrom(_ id: UUID?, in namespace: Namespace.ID?) -> some View {
        if #available(iOS 18.0, *), CardZoom.works, let id, let namespace {
            navigationTransition(.zoom(sourceID: id, in: namespace))
        } else {
            self
        }
    }
}

/// A route's page: it remembers the card it was opened from for as long as it is open.
struct ZoomedRoute: View {
    let route: AppRoute
    let zoom: CardZoom?
    @State private var card: UUID?

    init(route: AppRoute, zoom: CardZoom?) {
        self.route = route
        self.zoom = zoom
        _card = State(initialValue: zoom?.card(for: route))
    }

    var body: some View {
        RouteScreen(route: route)
            .zoomsFrom(card, in: zoom?.namespace)
            .onAppear { zoom?.taken() }
    }
}

/// Opens a route from the place tapped, with no look of its own.
struct RouteButton<Label: View>: View {
    @Environment(AppModel.self) private var model: AppModel?
    @Environment(\.cardZoom) private var zoom
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let route: AppRoute
    /// What the page needs set before it opens.
    let before: (() -> Void)?
    /// false for a whole card with its own surface.
    let part: Bool
    let label: Label
    /// Its own id: the same route can stand on a page twice.
    @State private var card = UUID()

    init(route: AppRoute, before: (() -> Void)? = nil, part: Bool = true, @ViewBuilder label: () -> Label) {
        self.route = route
        self.before = before
        self.part = part
        self.label = label()
    }

    var body: some View {
        if let zoom, let model {
            Button {
                before?()
                zoom.open(route, from: card, reduceMotion: reduceMotion, in: model)
            } label: { label }
                .zoomSource(card, in: zoom.namespace, part: part)
        } else if let before {
            Button { before(); model?.push(route) } label: { label }
        } else {
            NavigationLink(value: route) { label }
        }
    }
}

/// A card with buttons of its own: it gets the action that opens the route and
/// the page grows from the whole card.
struct RouteCard<Content: View>: View {
    @Environment(AppModel.self) private var model: AppModel?
    @Environment(\.cardZoom) private var zoom
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let route: AppRoute
    @ViewBuilder let content: (_ open: @escaping () -> Void) -> Content
    @State private var card = UUID()

    var body: some View {
        content {
            if let zoom, let model { zoom.open(route, from: card, reduceMotion: reduceMotion, in: model) } else { model?.push(route) }
        }
        .zoomSource(card, in: zoom?.namespace)
    }
}

/// A card that opens a page which is not an AppRoute.
struct CardLink<Page: View, Label: View>: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var namespace
    @State private var card = UUID()
    let part: Bool
    let page: () -> Page
    let label: Label

    init(part: Bool = false, @ViewBuilder page: @escaping () -> Page, @ViewBuilder label: () -> Label) {
        self.part = part
        self.page = page
        self.label = label()
    }

    var body: some View {
        NavigationLink { page().zoomsFrom(reduceMotion ? nil : card, in: namespace) } label: { label }
            .zoomSource(card, in: namespace, part: part)
    }
}

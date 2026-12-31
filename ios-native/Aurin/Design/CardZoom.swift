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
    /// The zoom also closes a page by dragging it down. Pages with something typed or
    /// built in them slide in, it is too easy to do by mistake there, and so do pages
    /// with pull to refresh: the drag closed them and never loaded (simulator, iOS 27.2).
    var zooms: Bool {
        switch self {
        case .foodWeek, .shoppingList, .muscles, .myWorkouts, .friendWorkouts, .trainingPlan: return false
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

    /// The place a page grows from. No clip shape here: the system cuts the label to it at rest too, and
    /// a text without a card of its own then loses its first letters. Cards round their own background.
    /// `bare`: such a text or picture. It gets a margin around it (the layout stays), so the round
    /// corners of the growing page do not cut into it.
    @ViewBuilder func zoomSource(_ id: UUID, in namespace: Namespace.ID?, bare: Bool = false) -> some View {
        if #available(iOS 18.0, *), CardZoom.works, let namespace {
            padding(bare ? 16 : 0).matchedTransitionSource(id: id, in: namespace).padding(bare ? -16 : 0)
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
    /// The label has no card of its own (zoomSource).
    let bare: Bool
    let label: Label
    /// Its own id: the same route can stand on a page twice.
    @State private var card = UUID()

    init(route: AppRoute, before: (() -> Void)? = nil, bare: Bool = false, @ViewBuilder label: () -> Label) {
        self.route = route
        self.before = before
        self.bare = bare
        self.label = label()
    }

    var body: some View {
        if let zoom, let model {
            Button {
                before?()
                zoom.open(route, from: card, reduceMotion: reduceMotion, in: model)
            } label: { label }
                .zoomSource(card, in: zoom.namespace, bare: bare)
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
    @Environment(AppModel.self) private var model: AppModel?
    @Environment(\.cardZoom) private var zoom
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var namespace
    @State private var card = UUID()
    /// Off for a page with pull to refresh (AppRoute.zooms).
    let zooms: Bool
    /// The label has no card of its own (zoomSource).
    let bare: Bool
    let page: () -> Page
    let label: Label

    init(zooms: Bool = true, bare: Bool = false, @ViewBuilder page: @escaping () -> Page, @ViewBuilder label: () -> Label) {
        self.zooms = zooms
        self.bare = bare
        self.page = page
        self.label = label()
    }

    var body: some View {
        NavigationLink {
            page().zoomsFrom(reduceMotion || !zooms ? nil : card, in: namespace)
                .onAppear { if let zoom { model?.cardPages[zoom.tab] = card } }
                .onDisappear { if let zoom, model?.cardPages[zoom.tab] == card { model?.cardPages[zoom.tab] = nil } }
        } label: { label }
            .zoomSource(card, in: namespace, bare: bare)
    }
}

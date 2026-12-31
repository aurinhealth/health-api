import SwiftUI

/// Every screen a card, a widget on the home screen or a notification can open.
/// Each tab has its own navigation stack; a card pushes its detail onto the
/// stack of the tab it sits on, so "Zpět" returns to where the user was.
enum AppRoute: Hashable {
    case readiness
    case sleep
    /// A value of Zdraví with its own detail (HealthValuePage.swift).
    case metric(HealthMetric)
    case weight
    case form
    case vo2max
    /// Aurin age from the top of Health (HealthHome.swift).
    case aurinAge
    /// Active energy day by day with the day's activities (Training → Aktivní výdej).
    case activeEnergy
    /// Minutes in the heart-rate zones week by week (Training → Aktivní minuty v zónách).
    case zones
    /// Steps today, this week and over 30 days (Today → Pohyb).
    case steps
    /// The day's strain, what it is made of and the form forecast (Today → Zátěž).
    case strain
    /// A past day's Námaha (Training → the day chosen in the calendar).
    case strainDay(String)
    /// Regenerace from the coach's card on Today (RecoveryViews.swift).
    case recoveryTime
    /// Today's stretch after a ride, run or swim (its sport), from the push after it (StretchPush).
    case stretch(String)
    case gym(String)
    /// The day's gym sheet opened from one of its done lifting activities: a
    /// day can have several, and ⋯ Smazat aktivitu deletes this one.
    case gymSession(WeekSession)
    case activity(WeekSession)
    case planned(WeekSession)
    case sleepSettings
    case gymBuilder
    /// "Trénink: horní část těla" from Svaly: the proposal straight away, its length the usual one.
    case gymQuick
    /// "Sestavit z odpočatých" under the Odpočaté chip: the proposal straight away, only rested muscles.
    case gymRested
    /// "Sestavit krátký trénink" when no big muscle is rested: 30 minutes of the rested smaller muscles.
    case gymShort
    case exerciseLibrary
    /// The library with the choice of sports; .workoutLibrary opens one sport.
    case library
    case workoutLibrary(String)
    case equipment
    case trainingMode(String)
    /// Training › Levels (LevelsView.swift).
    case levels
    /// Posilovna naživo (GymLive.swift): the day, and whether it starts with the last workout's exercises.
    case liveGym(String, Bool)
    /// The coach's sessions for the rest of the week, the review of today, the records.
    case weekPlan
    /// Training › This week: its workouts by day (ThisWeek.swift).
    case thisWeek
    /// Health → Sleep debt: the seven nights against their needs.
    case sleepDebt
    case dayReview
    case insights
    /// Trénink → Svaly: how tired each muscle is (MuscleViews.swift).
    case muscles
    /// Svaly → one muscle (its id in /app/api/muscles): strength and how often.
    case muscle(String)
    /// Svaly → a group with more muscles (Shoulders, Arms…): its FreshnessGroup id.
    case muscleGroup(String)
    /// Svaly → Hard sets: every muscle group's hard sets of the last 7 days (C1).
    case hardSets
    /// The exercise catalogue on one muscle chip (BodyFigure id).
    case exercises(String)
    /// Cycle tracking's calendar (Health → Cyklus).
    case cycle
    /// Aktivita dne: Další možnosti from Today's card (false), every option
    /// with the day's activity from + (true).
    case coachPick(Bool)
    /// Knihovna → Moje tréninky and Od přátel (MyWorkouts.swift).
    case myWorkouts
    case friendWorkouts
    /// A friend's link opened in the app (aurin.health/t/<id>).
    case sharedWorkout(String)
    /// A saved or received workout planned for a day with the athlete's own weights.
    case planTemplate(TemplatePlanRequest)
    /// Deník for a day (Today's card), Co na tebe působí, and one item's detail (key, metric).
    case journal(String)
    case journalImpact
    case journalItem(String, String)
    /// Food → Week: the week's energy, its balance and water.
    case foodWeek
    /// Food → what the day's calorie target is made of, by its day.
    case dailyTarget(String)
    /// Food → one of the day's meals by its type, the day's drinks, its vitamins and minerals.
    case meal(String)
    case drinks
    case nutrients(String)
    /// Food → Meals this week and what opens from it (Screens/Household).
    case mealWeek
    case mealPlan
    case mealPlanSetup
    case shoppingList
    case myRecipes
    /// A planned meal by its day and type.
    case plannedMeal(String, String)
    /// A dish picked in Swap or My recipes, before it takes a meal.
    case dishPreview(DishPreview)
    /// A link that shares the meal plan (aurin.health/h/<token>).
    case householdInvite(String)
    /// The running plan, from "Otevřít plán" under a plan the coach started.
    case trainingPlan
    /// Training → Choose a plan: the four goals (ChoosePlanView.swift).
    case choosePlan
    /// A race before its plan: its kind, day and goal time (RacePlanView.swift).
    case racePlan(RaceDraft)
    /// A plan before it starts (PlanSetupView.swift).
    case planPreview(PlanPick)
    case loseWeight
    /// The sports of the week, the experience and the time (TrainingFocusView.swift).
    case trainingFocus
    case trainingTime
    /// Training → Load: "balance" (every workout) or "muscle" (gym sets only).
    case load(String)

    /// The tab a deep link (aurin://open/sleep) opens the route on.
    var tab: AppTab {
        switch self {
        case .readiness, .sleep, .sleepDebt, .metric, .weight, .cycle, .aurinAge: return .health
        case .sleepSettings, .dayReview, .steps, .strain, .recoveryTime, .stretch, .coachPick, .journal, .journalImpact, .journalItem: return .today
        case .dailyTarget, .meal, .drinks, .nutrients, .mealWeek, .mealPlan, .mealPlanSetup, .shoppingList, .myRecipes, .plannedMeal, .dishPreview, .householdInvite: return .food
        default: return .training
        }
    }

    /// A screen with work in progress (a workout being logged, built or
    /// planned): switching tabs keeps it open instead of going back.
    var keepsPlace: Bool {
        switch self {
        case .gym, .gymSession, .gymBuilder, .gymQuick, .gymRested, .gymShort, .trainingMode, .liveGym, .planTemplate: return true
        default: return false
        }
    }

    /// The day's gym plan a workout is started from (its builder shows it once saved).
    func showsGymPlan(_ date: String) -> Bool {
        switch self {
        case .gym(let day): return day == date
        case .gymSession(let session), .planned(let session): return session.date == date
        case .gymBuilder, .gymQuick, .gymRested, .gymShort: return true
        default: return false
        }
    }

    /// The app's own link scheme.
    static let schemes: Set<String> = ["aurin"]

    /// Hosts of shared workout links.
    static let linkHosts: Set<String> = ["aurin.health", "www.aurin.health"]

    /// aurin://open/<name>: the home-screen widgets link here. A shared
    /// workout's link opens here too, as a universal link or from its web page.
    init?(url: URL) {
        let parts = url.pathComponents.filter { $0 != "/" }
        if url.scheme == "https", Self.linkHosts.contains(url.host() ?? "") {
            if parts.count == 2, parts[0] == "h", Self.isInvite(parts[1]) {
                self = .householdInvite(parts[1])
                return
            }
            guard parts.count == 2, parts[0] == "t", Self.isShareId(parts[1]) else { return nil }
            self = .sharedWorkout(parts[1])
            return
        }
        guard Self.schemes.contains(url.scheme ?? ""), url.host() == "open" else { return nil }
        switch parts.first {
        case "readiness": self = .readiness
        case "sleep": self = .sleep
        case "heart", "hrv": self = .metric(.hrv)
        case "metric" where parts.count > 1: guard let metric = HealthMetric(rawValue: parts[1]) else { return nil }; self = .metric(metric)
        case "weight": self = .weight
        case "form": self = .form
        case "vo2max": self = .vo2max
        case "aurin-age": self = .aurinAge
        case "active-energy": self = .activeEnergy
        case "zones": self = .zones
        case "steps": self = .steps
        case "strain": self = .strain
        // What a link carries is checked here: a day is yyyy-MM-dd, a sport and
        // a muscle come from their lists, so nothing else reaches a request or a file name.
        case "library": self = parts.count > 1 && LibrarySport.find(parts[1]) != nil ? .workoutLibrary(parts[1]) : .library
        case "gym": self = .gym(parts.count > 1 && Self.isDay(parts[1]) ? parts[1] : AppModel.localDate(Date()))
        case "sleep-settings": self = .sleepSettings
        case "gym-builder": self = .gymBuilder
        case "exercises": self = .exerciseLibrary
        case "week-plan": self = .weekPlan
        case "food-week": self = .foodWeek
        case "day-review": self = .dayReview
        case "records": self = .insights
        case "muscles": self = .muscles
        case "muscle" where parts.count > 1: guard Self.isMuscleId(parts[1]) else { return nil }; self = .muscle(parts[1])
        case "muscle-group" where parts.count > 1: guard Self.isMuscleId(parts[1]) else { return nil }; self = .muscleGroup(parts[1])
        case "cycle": self = .cycle
        case "sleep-debt": self = .sleepDebt
        case "journal": self = .journal(parts.count > 1 && Self.isDay(parts[1]) ? parts[1] : AppModel.shift(AppModel.localDate(Date()), by: -1) ?? AppModel.localDate(Date()))
        case "my-workouts": self = .myWorkouts
        case "friend-workouts": self = .friendWorkouts
        case "meals": self = .mealWeek
        case "household" where parts.count > 1 && Self.isInvite(parts[1]): self = .householdInvite(parts[1])
        case "share" where parts.count > 1 && Self.isShareId(parts[1]): self = .sharedWorkout(parts[1])
        default: return nil
        }
    }

    /// A day as the server writes it: "2026-10-30".
    static func isDay(_ text: String) -> Bool {
        text.count == 10 && text.enumerated().allSatisfy { i, c in i == 4 || i == 7 ? c == "-" : c.isASCII && c.isNumber }
    }

    /// A muscle's id in /app/api/muscles: lower-case letters and underscores (upper_back).
    static func isMuscleId(_ id: String) -> Bool {
        !id.isEmpty && id.count <= 40 && id.allSatisfy { $0.isASCII && ($0.isLowercase || $0.isNumber || $0 == "_") }
    }

    /// An invitation's token: letters and digits (src/household.js randomId).
    static func isInvite(_ token: String) -> Bool {
        (12...64).contains(token.count) && token.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    /// A link's id: ten letters and digits (src/workout-templates.js).
    static func isShareId(_ id: String) -> Bool {
        id.count == 10 && id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }
}

/// A whole tab opened by a deep link (aurin://open/food).
enum TabLink {
    static func tab(_ url: URL) -> AppTab? {
        guard AppRoute.schemes.contains(url.scheme ?? ""), url.host() == "open" else { return nil }
        switch url.pathComponents.filter({ $0 != "/" }).first {
        case "today": return .today
        case "training": return .training
        case "food": return .food
        case "health": return .health
        default: return nil
        }
    }
}

extension View {
    /// The destinations of every route, for each tab's navigation stack.
    func appRoutes() -> some View {
        modifier(AppRoutes())
    }
}

struct RouteScreen: View {
    @Environment(AppModel.self) private var model
    let route: AppRoute

    var body: some View {
        switch route {
        case .readiness, .sleep, .metric, .weight, .vo2max, .aurinAge:
            HealthRoute(route: route)
        case .form:
            if let training = model.training { FormDetailView(training: training) } else { LoadingScreen { await model.refreshTraining() } }
        case .activeEnergy: HealthValuePage(value: .activeEnergy)
        case .zones:
            if let training = model.training { ZonesDetailView(training: training) } else { LoadingScreen { await model.refreshTraining() } }
        case .steps: StepsPage()
        case .foodWeek: FoodWeekView()
        case .dailyTarget(let date): DailyTargetRoute(date: date)
        case .meal(let type): MealDetailView(type: type)
        case .drinks: DrinkHistoryView()
        case .nutrients(let date): NutrientsView(date: date)
        case .mealWeek: MealsWeekView()
        case .mealPlan: MealPlanView()
        case .mealPlanSetup: MealPlanSetupView()
        case .shoppingList: ShoppingListView()
        case .myRecipes: MyRecipesView()
        case .plannedMeal(let date, let meal): PlannedMealView(date: date, meal: meal)
        case .dishPreview(let preview): PlannedMealView(date: preview.date, meal: preview.meal, preview: preview)
        case .householdInvite(let token): HouseholdInviteView(token: token)
        case .strain: StrainDetailView()
        case .strainDay(let date): StrainDetailView(date: date)
        case .recoveryTime: RecoveryTimeView()
        case .stretch(let sport): TodayStretchView(sport: sport)
        case .gym(let date): GymSessionView(date: date)
        case .gymSession(let session): GymSessionView(date: session.date, session: session)
        case .activity(let session): ActivityDetailView(session: session)
        case .planned(let session): PlannedWorkoutView(session: session)
        case .sleepSettings: SleepSettingsView(route: true)
        case .gymBuilder: GymBuilderView(date: AppModel.localDate(Date()))
        case .gymQuick: GymBuilderView(date: AppModel.localDate(Date()), quick: true)
        case .gymRested: GymBuilderView(date: AppModel.localDate(Date()), quick: true, rested: true)
        case .gymShort: GymBuilderView(date: AppModel.localDate(Date()), quick: true, rested: true, short: true)
        case .exerciseLibrary: ExerciseLibraryView()
        case .library: TrainingLibraryView()
        case .workoutLibrary(let sport): TrainingLibraryView(sport: sport)
        case .equipment: EquipmentView()
        case .trainingMode(let date): TrainingModeView(date: date)
        case .levels: LevelsView()
        case .liveGym(let date, let repeatLast): LiveGymView(date: date, repeatLast: repeatLast)
        case .weekPlan: WeekPlanView()
        case .thisWeek: ThisWeekPage()
        case .sleepDebt: SleepDebtPage()
        case .dayReview: DayReviewView()
        case .insights: InsightsView()
        case .muscles: MusclesView()
        case .muscle(let id): MuscleDetailView(id: id)
        case .muscleGroup(let id): MuscleGroupView(id: id)
        case .hardSets: HardSetsView()
        case .exercises(let muscle): ExerciseLibraryView(muscle: muscle)
        case .cycle: CyclePage()
        case .coachPick(let all): CoachPickView(all: all)
        case .myWorkouts: MyWorkoutsView(friends: false)
        case .friendWorkouts: MyWorkoutsView(friends: true)
        case .sharedWorkout(let id): SharedWorkoutView(id: id)
        case .planTemplate(let request): GymBuilderView(date: request.date ?? AppModel.localDate(Date()), template: request)
        case .journal(let date): JournalView(date: date)
        case .journalImpact: PatternsPage()
        case .journalItem(let key, let metric): JournalItemView(key: key, metric: metric)
        case .trainingPlan: TrainingPlanRouteView()
        case .choosePlan: ChoosePlanView()
        case .racePlan(let race): RacePlanView(race: race)
        case .planPreview(let pick): PlanSetupView(pick: pick)
        case .loseWeight: LoseWeightView()
        case .trainingFocus: TrainingFocusView()
        case .trainingTime: AvailabilityView { Task { await model.refreshTraining() } }
        case .load(let kind):
            if let training = model.training { LoadDetailView(kind: LoadKind(rawValue: kind) ?? .balance, training: training) } else { LoadingScreen { await model.refreshTraining() } }
        }
    }
}

/// The Health details also open from Today and from widgets, before the
/// Health screen has loaded: they load its data first.
struct HealthRoute: View {
    @Environment(AppModel.self) private var model
    let route: AppRoute
    @State private var info = false

    var body: some View {
        content
            // The saved copy shows at once; a stale one loads again (a detail
            // opened from Today before the Health screen was visited).
            .task { await model.refreshIfStale(.health) }
    }

    @ViewBuilder private var content: some View {
        if let health = model.health {
            switch route {
            case .readiness:
                // Today's check-in stays changeable here once Today hides it.
                // Today's green: readiness lives on Today (concept 4, Health keeps a row).
                DetailScreen(glow: Palette.Glow.today, title: "Připravenost",
                             info: ChromeAction(systemImage: "info", label: "Jak se to měří") { info = true }) {
                    ReadinessDetailContent(health: health, summary: model.today?.summary, noWearable: model.noWearable)
                }
                .sheet(isPresented: $info) { ReadinessInfo() }
            // The new detail template (redesign H): the value, its siblings, chart and trend.
            case .metric(let metric): HealthValuePage(value: HealthValue(metric: metric) ?? .restingHR)
            case .weight: HealthValuePage(value: .weight)
            case .vo2max: VO2maxPage(health: health)
            case .aurinAge: AurinAgePage(health: health)
            default: SleepDetailView(health: health)
            }
        } else {
            LoadingScreen(message: model.healthError) { await model.refreshHealth() }
        }
    }
}

/// A detail waiting for its data: a spinner, or the error with "Zkusit znovu".
struct LoadingScreen: View {
    var message: String? = nil
    var load: () async -> Void

    var body: some View {
        // A spinner or an error has nothing to ask the coach about.
        DetailScreen(glow: Palette.Glow.health, showsCoach: false) {
            VStack(spacing: 16) {
                if let message {
                    Text(message).font(Typo.sentence(20)).foregroundStyle(Palette.secondary).multilineTextAlignment(.center)
                    Button("Zkusit znovu") { Task { await load() } }.font(Typo.bodyStrong)
                } else {
                    ProgressView()
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 80)
        }
        .task { if message == nil { await load() } }
    }
}

/// A card that opens a route: the whole card is the button, with a chevron hint.
/// The page grows from it (Design/CardZoom.swift).
struct RouteLink<Label: View>: View {
    let route: AppRoute
    /// What the page needs set before it opens.
    var before: (() -> Void)?
    /// The label has no card of its own (zoomSource).
    var bare = false
    @ViewBuilder var label: Label

    var body: some View {
        RouteButton(route: route, before: before, bare: bare) { label }
            .buttonStyle(PressableCardStyle())
            // The smoke test (AurinUITests) finds a card by its route: "open.readiness".
            .accessibilityIdentifier("open.\(route)")
    }
}

/// Cards shrink a little while pressed, so it is clear they open something.
struct PressableCardStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .opacity(configuration.isPressed ? 0.92 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

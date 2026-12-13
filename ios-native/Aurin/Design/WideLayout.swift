import SwiftUI

// A wide window: iPhone Duo open (its inner display in landscape), or the app
// beside another one when it gets most of that display. From this width the
// tabs lay their cards out in two columns and the tab bar stays its phone
// width in the middle. Narrower (the Duo closed, half of the open display, any
// other iPhone) everything stays as on a phone.

enum WideLayout {
    /// Two columns from this window width on (points).
    static let minWidth: CGFloat = 720
    /// The tab bar's width in a wide window: a phone's, not the whole display.
    static let tabBarWidth: CGFloat = 440
    /// The gap between the two columns.
    static let gap: CGFloat = 20
}

extension EnvironmentValues {
    /// The window is at least WideLayout.minWidth wide (RootView).
    @Entry var wideLayout = false
}

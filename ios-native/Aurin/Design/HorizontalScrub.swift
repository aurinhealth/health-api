import SwiftUI

extension View {
    /// A tap or a sideways drag picks the place under the finger, in points from
    /// the left edge. A finger that goes up or down only scrolls the page.
    func horizontalScrub(_ pick: @escaping (CGFloat) -> Void) -> some View {
        contentShape(Rectangle())
            .simultaneousGesture(DragGesture(minimumDistance: 0)
                .onChanged { drag in
                    let across = abs(drag.translation.width)
                    if across > 6, across > abs(drag.translation.height) { pick(drag.location.x) }
                }
                .onEnded { drag in
                    if abs(drag.translation.width) <= 6, abs(drag.translation.height) <= 6 { pick(drag.location.x) }
                })
    }
}

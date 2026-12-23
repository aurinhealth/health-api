import SwiftUI
import XCTest
@testable import Aurin

/// Pictures of the opened pages and new widgets, light and dark, in the size of their content.
@MainActor
enum OpenedPictures {
    static func render(_ name: String, height: CGFloat? = nil, typeSize: DynamicTypeSize = .large, @ViewBuilder _ content: () -> some View) throws {
        let path = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"]
        let folder = path.map { URL(fileURLWithPath: $0) } ?? FileManager.default.temporaryDirectory.appending(path: "snapshots")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let scene = try XCTUnwrap(ProStore.anchorScene())
        let width: CGFloat = 402
        for (suffix, style) in [("light", UIUserInterfaceStyle.light), ("dark", .dark)] {
            // Without a fixed height the content takes its own, as in the app's scroll view: squeezed by a point the big numbers shrank.
            let view = content()
                .fixedSize(horizontal: false, vertical: height == nil)
                .frame(width: width)
                .environment(\.openedPageMoves, false)
                .environment(\.locale, L10n.locale)
                .dynamicTypeSize(typeSize)
            let controller = UIHostingController(rootView: view)
            if height == nil { controller.safeAreaRegions = [] }
            controller.overrideUserInterfaceStyle = style
            controller.view.frame = CGRect(x: 0, y: 0, width: width, height: 2000)
            controller.view.layoutIfNeeded()
            let fitted = height ?? controller.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude)).height
            let size = CGSize(width: width, height: min(ceil(fitted), 4000))
            let window = UIWindow(windowScene: scene)
            window.frame = CGRect(origin: .zero, size: size)
            window.rootViewController = controller
            window.isHidden = false
            controller.view.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.4))
            controller.view.layoutIfNeeded()
            let format = UIGraphicsImageRendererFormat()
            // A taller picture than this comes out black in twice the size.
            format.scale = size.height > 2400 ? 1 : 2
            let image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
                _ = controller.view.drawHierarchy(in: CGRect(origin: .zero, size: size), afterScreenUpdates: true)
            }
            window.isHidden = true
            window.rootViewController = nil
            try XCTUnwrap(image.pngData(), name).write(to: folder.appending(path: "\(name)-\(suffix).png"))
        }
    }
}

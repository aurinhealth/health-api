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
            // A view taller than about 2,700 points is drawn black: it passes through the window in parts, as in a scroll view.
            let part = CGSize(width: width, height: min(size.height, 2000))
            let host = UIViewController()
            host.view.clipsToBounds = true
            host.addChild(controller)
            host.view.addSubview(controller.view)
            controller.didMove(toParent: host)
            let window = UIWindow(windowScene: scene)
            window.frame = CGRect(origin: .zero, size: part)
            window.rootViewController = host
            window.isHidden = false
            controller.view.frame = CGRect(origin: .zero, size: size)
            controller.view.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.4))
            controller.view.layoutIfNeeded()
            let format = UIGraphicsImageRendererFormat()
            format.scale = 2
            let image = UIGraphicsImageRenderer(size: size, format: format).image { _ in
                for top in stride(from: 0, to: size.height, by: part.height) {
                    controller.view.frame.origin.y = -top
                    host.view.layoutIfNeeded()
                    _ = host.view.drawHierarchy(in: CGRect(origin: CGPoint(x: 0, y: top), size: part), afterScreenUpdates: true)
                }
            }
            window.isHidden = true
            window.rootViewController = nil
            try XCTUnwrap(image.pngData(), name).write(to: folder.appending(path: "\(name)-\(suffix).png"))
        }
    }
}

import SwiftUI

/// A food's picture at the start of its row: 44 pt, no circle and no
/// background. The name beside it says the same, so VoiceOver skips it.
struct FoodThumb: View {
    let name: String
    var own = false
    private var isRaw = false

    var body: some View {
        Group {
            if let image = Self.image((isRaw ? FoodPicture.shared?.raw(name) : FoodPicture.shared?.id(name, own: own)) ?? FoodPicture.plate) {
                Image(uiImage: image).resizable().scaledToFit()
            } else {
                Color.clear
            }
        }
        .frame(width: 44, height: 44)
        .accessibilityHidden(true)
    }

    init(name: String, own: Bool = false) {
        self.name = name
        self.own = own
    }

    /// A recipe's ingredient or a line of the shopping list.
    init(raw name: String) {
        self.init(name: name)
        isRaw = true
    }

    init(product: FoodProduct) {
        self.init(name: product.name, own: ["recipe", "composed"].contains(product.source ?? ""))
    }

    @MainActor private static let cache = NSCache<NSString, UIImage>()

    @MainActor static func image(_ id: String) -> UIImage? {
        if let kept = cache.object(forKey: id as NSString) { return kept }
        guard let url = Bundle.main.url(forResource: "food-" + id, withExtension: "webp"),
              let image = UIImage(contentsOfFile: url.path) else { return nil }
        cache.setObject(image, forKey: id as NSString)
        return image
    }
}

import SwiftUI
import UIKit

// One keyboard rule for the whole app (Petr 2026-11-16), set here once and not
// per screen:
// - dragging scrolled content hides it (keyboardRule at the root, and every
//   scroll view in the window once a field starts editing, for the sheets);
// - a tap anywhere outside a text field hides it: each window of the app gets
//   one tap recogniser that ends editing. It never cancels the tap, so the
//   button or row under the finger still works, and a pick from a list hides
//   it too; a tap into another text field keeps the keyboard up;
// - a text field's return key is Done (a screen may make it Search or Send)
//   and acts and hides;
// - a number pad has no return key, so it gets a bar with Done above it; the
//   weight keeps its decimal pad;
// - a text view (several lines, return is a new line) gets the keyboard-down
//   button above it, except the coach chat's message field (noHideBar).

@MainActor
enum KeyboardDismiss {
    private static let handler = Handler()
    private static var observers: [NSObjectProtocol] = []

    /// Once, at launch (AppDelegate): sheets and alerts bring their own key
    /// windows, so every window that becomes key gets the recogniser.
    static func install() {
        guard observers.isEmpty else { return }
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: UIWindow.didBecomeKeyNotification, object: nil, queue: .main) { note in
            guard let window = note.object as? UIWindow else { return }
            MainActor.assumeIsolated { attach(to: window) }
        })
        for name in [UITextField.textDidBeginEditingNotification, UITextView.textDidBeginEditingNotification] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { note in
                guard let field = note.object as? UIResponder else { return }
                MainActor.assumeIsolated { addHideButton(to: field) }
            })
        }
        // Detach HideBar when editing ends: on iOS 26/27 an inputAccessoryView left on a
        // field whose sheet/screen closes can stay orphaned at the bottom-right corner
        // with no keyboard on screen (Petr, 2026-12-02).
        for name in [UITextField.textDidEndEditingNotification, UITextView.textDidEndEditingNotification] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { note in
                guard let field = note.object as? UIResponder else { return }
                MainActor.assumeIsolated { removeHideButton(from: field) }
            })
        }
        observers.append(center.addObserver(forName: UIResponder.keyboardDidHideNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { activeBar?.isHidden = true }
        })
        observers.append(center.addObserver(forName: UIResponder.keyboardWillShowNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { activeBar?.isHidden = false }
        })
    }

    /// Weak reference to the latest HideBar so keyboardDidHide hides it even if UIKit
    /// orphans the accessory view without firing textDidEndEditing.
    private static weak var activeBar: HideBar?

    /// On while the coach chat is open (CoachView): its text field gets no bar.
    static var noHideBar = false

    static let numberPads: Set<UIKeyboardType> = [.numberPad, .decimalPad, .phonePad, .asciiCapableNumberPad]

    private static func addHideButton(to field: UIResponder) {
        // SwiftUI can bring its own, empty strip (its keyboard toolbar's
        // host): Done went missing on the setup's height and weight (device
        // test of build 602). The app has no keyboard toolbar of its own, so
        // the strip is replaced.
        if let text = field as? UITextField {
            if !(text.inputAccessoryView is HideBar), numberPads.contains(text.keyboardType) {
                let bar = HideBar(done: true)
                activeBar = bar
                text.inputAccessoryView = bar
                text.reloadInputViews()
            } else if let bar = text.inputAccessoryView as? HideBar {
                bar.isHidden = false
                activeBar = bar
            }
        } else if let text = field as? UITextView, text.isEditable {
            // Several lines: return is a new line, whatever the root's Done label says.
            text.returnKeyType = .default
            // The coach's message field sits right on the keyboard: the bar lifted
            // it and "Aurin Coach is an AI" 44 pt above the keys (Petr 2026-12-02,
            // IMG_0622). A drag or a tap outside still hides the keyboard there.
            if noHideBar {
                text.inputAccessoryView = nil
            } else if !(text.inputAccessoryView is HideBar) {
                let bar = HideBar(done: false)
                activeBar = bar
                text.inputAccessoryView = bar
            } else if let bar = text.inputAccessoryView as? HideBar {
                bar.isHidden = false
                activeBar = bar
            }
            text.reloadInputViews()
        }
        if let view = field as? UIView, let window = view.window { dragHides(in: window) }
    }

    private static func removeHideButton(from field: UIResponder) {
        if let text = field as? UITextField, text.inputAccessoryView is HideBar {
            text.inputAccessoryView = nil
            text.reloadInputViews()
        } else if let text = field as? UITextView, text.inputAccessoryView is HideBar {
            text.inputAccessoryView = nil
            text.reloadInputViews()
        }
    }

    /// Every scroll view on screen hides the keyboard when dragged, also in
    /// sheets and lists the root's keyboardRule does not reach.
    private static func dragHides(in view: UIView) {
        if let scroll = view as? UIScrollView, !(scroll is UITextView), scroll.keyboardDismissMode == .none { scroll.keyboardDismissMode = .interactive }
        for child in view.subviews { dragHides(in: child) }
    }

    /// The strip above the keys: Done for a number pad, the keyboard-down
    /// button for a text view, on the right.
    private final class HideBar: UIInputView {
        init(done: Bool) {
            super.init(frame: CGRect(x: 0, y: 0, width: 0, height: 44), inputViewStyle: .keyboard)
            autoresizingMask = .flexibleWidth
            var config = UIButton.Configuration.gray()
            if done {
                var title = AttributedString(L10n.tr("Hotovo"))
                title.uiKit.font = UIFont.systemFont(ofSize: UIFont.preferredFont(forTextStyle: .body).pointSize, weight: .semibold)
                config.attributedTitle = title
            } else {
                config.image = UIImage(systemName: "keyboard.chevron.compact.down",
                                       withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .medium))
            }
            config.cornerStyle = .capsule
            config.contentInsets = NSDirectionalEdgeInsets(top: 6, leading: 14, bottom: 6, trailing: 14)
            config.baseForegroundColor = .label
            // Solid: on iOS 26 the strip is clear and the page's text showed through the button.
            config.background.backgroundColor = .systemGray5
            // To whatever field is editing: this bar lives in the keyboard's
            // own window, so ending editing in its window ended nothing (IMG_0533).
            let button = UIButton(configuration: config, primaryAction: UIAction { _ in
                UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
            })
            button.accessibilityLabel = L10n.tr(done ? "Hotovo" : "Skrýt klávesnici")
            button.accessibilityIdentifier = done ? "keyboard.done" : "keyboard.hide"
            button.translatesAutoresizingMaskIntoConstraints = false
            addSubview(button)
            NSLayoutConstraint.activate([
                button.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -12),
                button.centerYAnchor.constraint(equalTo: centerYAnchor)
            ])
        }

        required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    }

    private static func attach(to window: UIWindow) {
        if window.gestureRecognizers?.contains(where: { $0.name == Handler.name }) == true { return }
        let tap = UITapGestureRecognizer(target: handler, action: #selector(Handler.tapped(_:)))
        tap.name = Handler.name
        tap.cancelsTouchesInView = false
        tap.delaysTouchesEnded = false
        tap.delegate = handler
        window.addGestureRecognizer(tap)
    }

    private final class Handler: NSObject, UIGestureRecognizerDelegate {
        static let name = "aurin.keyboardDismiss"

        @objc func tapped(_ tap: UITapGestureRecognizer) {
            tap.view?.endEditing(true)
        }

        // Taps into a text field or text view (SwiftUI's TextField and
        // TextEditor are both) don't count: they move the cursor or focus.
        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            var view = touch.view
            while let current = view {
                if current is UITextField || current is UITextView { return false }
                view = current.superview
            }
            return true
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
            true
        }
    }
}

extension View {
    /// The keyboard rule's SwiftUI half, once at the root (AurinApp): dragging a
    /// scroll view hides the keyboard and a text field's return key reads Done.
    func keyboardRule() -> some View {
        scrollDismissesKeyboard(.interactively).submitLabel(.done)
    }
}

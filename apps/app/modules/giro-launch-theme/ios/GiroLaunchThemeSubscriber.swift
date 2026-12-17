import ExpoModulesCore
import UIKit

/// Gives the chosen theme to each window as it appears, so the splash screen inside it is
/// already right. Once JavaScript runs, React Native's Appearance does the same on every change.
public class GiroLaunchThemeSubscriber: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(windowDidBecomeVisible),
      name: UIWindow.didBecomeVisibleNotification,
      object: nil
    )
  }

  @objc private func windowDidBecomeVisible(_ notification: Notification) {
    let style = LaunchTheme.style
    guard style != .unspecified, let window = notification.object as? UIWindow else { return }
    window.overrideUserInterfaceStyle = style
  }
}

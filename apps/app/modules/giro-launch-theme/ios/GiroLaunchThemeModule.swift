import ExpoModulesCore

/// Keeps the theme chosen in the app for the next launch (see GiroLaunchThemeSubscriber).
public class GiroLaunchThemeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GiroLaunchTheme")

    Function("setTheme") { (theme: String) in
      LaunchTheme.save(theme)
    }
  }
}

enum LaunchTheme {
  private static let key = "giroLaunchTheme"

  static func save(_ theme: String) {
    if theme == "light" || theme == "dark" {
      UserDefaults.standard.set(theme, forKey: key)
    } else {
      UserDefaults.standard.removeObject(forKey: key)
    }
  }

  /// Unspecified follows the system.
  static var style: UIUserInterfaceStyle {
    switch UserDefaults.standard.string(forKey: key) {
    case "light": return .light
    case "dark": return .dark
    default: return .unspecified
    }
  }
}

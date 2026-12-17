package app.giro.launchtheme

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Tells the system the theme chosen in the app. It keeps it and draws the next splash screen
 * with it. Only Android 12 and newer: before, the splash screen follows the system.
 */
class GiroLaunchThemeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GiroLaunchTheme")

    Function("setTheme") { theme: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function
      val manager = appContext.reactContext?.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        ?: return@Function
      manager.setApplicationNightMode(
        when (theme) {
          "light" -> UiModeManager.MODE_NIGHT_NO
          "dark" -> UiModeManager.MODE_NIGHT_YES
          // Follows the system.
          else -> UiModeManager.MODE_NIGHT_AUTO
        }
      )
    }
  }
}

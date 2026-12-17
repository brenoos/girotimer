package app.giro.location

import android.content.Context
import android.location.LocationManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Whether the system's Location is on. Android 11 and older find Bluetooth devices only
 * with it on, and say nothing when it is off (src/bluetooth/transport.ts asks).
 */
class GiroLocationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GiroLocation")

    Function("isLocationEnabled") {
      val manager = appContext.reactContext?.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: return@Function true
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        manager.isLocationEnabled
      } else {
        manager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
          manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
      }
    }
  }
}

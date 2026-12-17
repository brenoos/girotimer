package app.giro.storeupdate

import android.app.Activity
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Google Play's own update, the immediate kind: a full screen of Play's that downloads the new
 * version, installs it and opens Giro again. Play says there is one only once it reaches this
 * device, so it never asks for a version the store can't give yet (src/ui/storeUpdate.ts asks).
 */
class GiroStoreUpdateModule : Module() {
  private var manager: AppUpdateManager? = null

  private fun manager(): AppUpdateManager? {
    // The application's context, not the activity's: the manager outlives any one activity.
    val context = appContext.reactContext?.applicationContext ?: return null
    return manager ?: AppUpdateManagerFactory.create(context).also { manager = it }
  }

  // A newer version this device can take now, or one whose update was started and not finished.
  private fun isWaiting(info: AppUpdateInfo): Boolean {
    val availability = info.updateAvailability()
    val waiting = availability == UpdateAvailability.UPDATE_AVAILABLE ||
      availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
    return waiting && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)
  }

  override fun definition() = ModuleDefinition {
    Name("GiroStoreUpdate")

    AsyncFunction("isUpdateAvailable") { promise: Promise ->
      val manager = manager() ?: return@AsyncFunction promise.resolve(false)
      manager.appUpdateInfo
        .addOnSuccessListener { info ->
          promise.resolve(isWaiting(info))
        }
        // Not installed from Play, or Play can't be reached: nothing to ask.
        .addOnFailureListener { promise.resolve(false) }
    }

    // Opens Play's update. True only when Play reports it went through (on success Play restarts
    // Giro, so this is rarely seen); false when there is none, it couldn't open, the person left
    // it or it failed, and src/ui/storeUpdate.ts then opens Giro's page in Play instead.
    AsyncFunction("startUpdate") { promise: Promise ->
      val manager = manager() ?: return@AsyncFunction promise.resolve(false)
      manager.appUpdateInfo
        .addOnSuccessListener { info ->
          // The activity of this moment, not of the call: Play's answer can come after a rotation.
          val activity = appContext.currentActivity
          if (!isWaiting(info) || activity == null || activity.isFinishing || activity.isDestroyed) {
            promise.resolve(false)
            return@addOnSuccessListener
          }
          val options = AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build()
          manager.startUpdateFlow(info, activity, options)
            .addOnSuccessListener { resultCode -> promise.resolve(resultCode == Activity.RESULT_OK) }
            .addOnFailureListener { promise.resolve(false) }
        }
        .addOnFailureListener { promise.resolve(false) }
    }
  }
}

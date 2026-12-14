package expo.modules.rclisten

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * "AI listens": records the sound of the reel playing inside Recollect (only this app's own
 * playback, never the microphone or other apps) into a temporary WAV file, so it can be turned
 * into text. Android requires its screen-capture consent for this, once per app session.
 */
class RcListenModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("RcListen")

    Function("isSupported") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q }
    Function("isReady") { ListenState.projection != null }

    // Shows Android's "Start recording with Recollect?" prompt and starts the capture service.
    AsyncFunction("prepare") { promise: Promise ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@AsyncFunction promise.resolve(false)
      if (ListenState.projection != null) return@AsyncFunction promise.resolve(true)
      val activity = appContext.currentActivity ?: return@AsyncFunction promise.resolve(false)
      val mpm = activity.getSystemService(MediaProjectionManager::class.java)
      val intent = if (Build.VERSION.SDK_INT >= 34) {
        // Whole-display config skips the "pick an app" step; only audio is ever captured.
        mpm.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
      } else mpm.createScreenCaptureIntent()
      pending?.resolve(false)
      pending = promise
      activity.startActivityForResult(intent, REQ)
    }

    OnActivityResult { activity: Activity, payload ->
      if (payload.requestCode != REQ) return@OnActivityResult
      val p = pending ?: return@OnActivityResult
      pending = null
      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null) return@OnActivityResult p.resolve(false)
      ListenState.onReady = { ok -> p.resolve(ok) }
      val svc = Intent(activity, ListenService::class.java)
        .putExtra("code", payload.resultCode)
        .putExtra("data", data)
      try {
        activity.startForegroundService(svc)
      } catch (e: Exception) {
        ListenState.onReady = null
        p.resolve(false)
      }
    }

    // Records into the app's cache folder; returns the file path, or "" if it couldn't start.
    AsyncFunction("start") { name: String, ownOnly: Boolean ->
      val dir = appContext.reactContext?.cacheDir ?: return@AsyncFunction ""
      val f = File(dir, name)
      if (ListenState.start(f.absolutePath, ownOnly)) f.absolutePath else ""
    }
    Function("setPaused") { paused: Boolean -> ListenState.paused = paused }
    AsyncFunction("stop") { ListenState.stop() }

    // Ends the capture session (removes the recording notice).
    Function("release") {
      ListenState.release()
      val ctx = appContext.reactContext
      if (ctx != null) ctx.stopService(Intent(ctx, ListenService::class.java))
    }

    Function("deleteFile") { path: String -> File(path).delete() }
  }

  companion object {
    const val REQ = 7331
  }
}

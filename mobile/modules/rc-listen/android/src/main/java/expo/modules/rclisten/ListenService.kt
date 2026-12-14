package expo.modules.rclisten

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/** Android only hands out a capture session to a foreground service; this is that service. */
class ListenService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val nm = getSystemService(NotificationManager::class.java)
    nm.createNotificationChannel(NotificationChannel(CHANNEL, "AI listening", NotificationManager.IMPORTANCE_LOW))
    val note = Notification.Builder(this, CHANNEL)
      .setContentTitle("Recollect is listening")
      .setContentText("Recording only the reel playing in Recollect, so AI can read what's said.")
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTE_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
    } else startForeground(NOTE_ID, note)

    val code = intent?.getIntExtra("code", 0) ?: 0
    @Suppress("DEPRECATION")
    val data: Intent? = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra("data", Intent::class.java) else intent?.getParcelableExtra("data")
    val ready = ListenState.onReady
    ListenState.onReady = null
    if (data == null || ListenState.projection != null) {
      ready?.invoke(ListenState.projection != null)
      return START_NOT_STICKY
    }
    try {
      val mpm = getSystemService(MediaProjectionManager::class.java)
      val p = mpm.getMediaProjection(code, data) ?: throw IllegalStateException("no projection")
      p.registerCallback(object : MediaProjection.Callback() {
        override fun onStop() {
          // Stopped from the system (status-bar chip, lock screen): end cleanly.
          ListenState.projectionStopped()
          stopSelf()
        }
      }, Handler(Looper.getMainLooper()))
      ListenState.projection = p
      ready?.invoke(true)
    } catch (e: Exception) {
      ready?.invoke(false)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    ListenState.release()
    super.onDestroy()
  }

  companion object {
    const val CHANNEL = "rc-listen"
    const val NOTE_ID = 4711
  }
}

package expo.modules.rclisten

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.os.Build
import android.os.Process
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/** The capture session and the one recording in progress (one reel at a time). */
object ListenState {
  private const val RATE = 16000 // 16 kHz mono is all speech-to-text needs, and keeps uploads small

  @Volatile var projection: MediaProjection? = null
  var onReady: ((Boolean) -> Unit)? = null
  @Volatile var paused = false

  private var rec: AudioRecord? = null
  private var thread: Thread? = null
  @Volatile private var running = false
  private var file: RandomAccessFile? = null
  private var path = ""
  @Volatile private var bytes = 0L
  @Volatile private var peak = 0

  @SuppressLint("MissingPermission")
  @Synchronized
  fun start(to: String, ownOnly: Boolean): Boolean {
    val p = projection ?: return false
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    finish()
    val cfg = AudioPlaybackCaptureConfiguration.Builder(p)
      .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
      .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
      .addMatchingUsage(AudioAttributes.USAGE_GAME)
    // Only sound Recollect itself plays (the reel), never other apps.
    if (ownOnly) cfg.addMatchingUid(Process.myUid())
    val fmt = AudioFormat.Builder()
      .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
      .setSampleRate(RATE)
      .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
      .build()
    val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val r = try {
      AudioRecord.Builder()
        .setAudioFormat(fmt)
        .setBufferSizeInBytes(maxOf(min, RATE * 2))
        .setAudioPlaybackCaptureConfig(cfg.build())
        .build()
    } catch (e: Exception) {
      return false
    }
    if (r.state != AudioRecord.STATE_INITIALIZED) {
      r.release()
      return false
    }
    val f = RandomAccessFile(to, "rw")
    f.setLength(0)
    f.write(ByteArray(44)) // WAV header, filled in when the recording ends
    file = f
    path = to
    bytes = 0
    peak = 0
    paused = false
    rec = r
    r.startRecording()
    running = true
    thread = Thread {
      val buf = ShortArray(2048)
      val bb = ByteBuffer.allocate(buf.size * 2).order(ByteOrder.LITTLE_ENDIAN)
      while (running) {
        val n = r.read(buf, 0, buf.size)
        if (n <= 0 || paused) continue
        bb.clear()
        var loud = 0
        for (i in 0 until n) {
          val a = abs(buf[i].toInt())
          if (a > loud) loud = a
          bb.putShort(buf[i])
        }
        if (loud > peak) peak = loud
        // Skip stretches of pure silence: nothing to transcribe, and it's billed by the minute.
        if (loud < 40) continue
        try {
          f.write(bb.array(), 0, n * 2)
          bytes += n * 2
        } catch (e: Exception) {
          running = false
        }
      }
    }.also { it.start() }
    return true
  }

  /** Ends the recording. Returns the file, how many seconds of sound it holds, and the loudest sample. */
  @Synchronized
  fun stop(): Map<String, Any> {
    val out = mapOf("path" to path, "secs" to bytes / (RATE * 2.0), "peak" to peak)
    finish()
    return out
  }

  private fun finish() {
    running = false
    try { thread?.join(1500) } catch (e: Exception) {}
    thread = null
    rec?.let {
      try { it.stop() } catch (e: Exception) {}
      it.release()
    }
    rec = null
    file?.let { f ->
      try {
        f.seek(0)
        f.write(header(bytes))
        f.close()
      } catch (e: Exception) {}
    }
    file = null
  }

  fun projectionStopped() {
    finish()
    projection = null
  }

  @Synchronized
  fun release() {
    finish()
    try { projection?.stop() } catch (e: Exception) {}
    projection = null
  }

  private fun header(data: Long): ByteArray {
    val b = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray()); b.putInt((36 + data).toInt()); b.put("WAVE".toByteArray())
    b.put("fmt ".toByteArray()); b.putInt(16); b.putShort(1); b.putShort(1)
    b.putInt(RATE); b.putInt(RATE * 2); b.putShort(2); b.putShort(16)
    b.put("data".toByteArray()); b.putInt(data.toInt())
    return b.array()
  }
}

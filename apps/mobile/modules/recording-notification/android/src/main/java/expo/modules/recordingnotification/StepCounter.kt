package expo.modules.recordingnotification

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import androidx.core.content.ContextCompat

/**
 * Counts steps during a recording with the phone's own step counter sensor (the same chip the
 * phone's health app uses). The sensor gives the steps since the phone started; this keeps the
 * steps taken since the recording began, leaving out time while it is paused. Android only counts
 * while someone listens, so the listener stays on for the whole recording.
 */
object StepCounter : SensorEventListener {
  private var manager: SensorManager? = null
  private var last: Float? = null
  private var total = 0.0
  private var paused = false
  @Volatile private var running = false

  fun hasSensor(context: Context): Boolean =
    (context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager)?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null

  fun allowed(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

  /** "ok", "denied" (permission not given) or "missing" (no step sensor on this phone). */
  fun status(context: Context): String = when {
    !hasSensor(context) -> "missing"
    !allowed(context) -> "denied"
    else -> "ok"
  }

  @Synchronized
  fun start(context: Context): Boolean {
    if (running) return true
    if (status(context) != "ok") return false
    val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    val sensor = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) ?: return false
    last = null
    total = 0.0
    paused = false
    running = sm.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
    if (running) manager = sm
    return running
  }

  @Synchronized
  fun setPaused(p: Boolean) {
    paused = p
  }

  /** Steps since start, or null when not counting. */
  @Synchronized
  fun count(): Double? = if (running) total else null

  @Synchronized
  fun stop(): Double? {
    if (!running) return null
    runCatching { manager?.unregisterListener(this) }
    manager = null
    running = false
    return total
  }

  @Synchronized
  override fun onSensorChanged(event: SensorEvent) {
    val v = event.values.firstOrNull() ?: return
    val prev = last
    last = v
    // The first reading only sets where counting starts; a smaller value means the phone restarted.
    if (prev == null || v < prev) return
    if (!paused) total += (v - prev).toDouble()
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}

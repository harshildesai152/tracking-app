package expo.modules.recordingnotification

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/**
 * All-day steps for the daily step goal (added in 0.2.38). The phone's step counter chip keeps
 * counting in the background and reports the steps since the phone started. This reads it now and
 * then (when the app opens, about every hour from an alarm, just before midnight and after a
 * restart) and adds the steps since the last reading to the day of that reading. Kept in the app's
 * own preferences, for the last 400 days; nothing leaves the phone.
 */
object DailySteps {
  private const val PREFS = "tracking_app_daily_steps"
  private const val KEY_ON = "on"
  private const val KEY_LAST = "last"
  private const val KEY_DAYS = "days"
  private const val KEY_SINCE = "since"
  const val ACTION_SAMPLE = "expo.modules.recordingnotification.STEPS_SAMPLE"
  private const val REQUEST = 0x57E95

  private val main = Handler(Looper.getMainLooper())

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun dayKey(cal: Calendar = Calendar.getInstance()): String =
    String.format(Locale.US, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))

  fun isOn(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_ON, false)

  /** Turns all-day counting on or off. On takes a first reading and sets the alarm. */
  fun setOn(ctx: Context, on: Boolean) {
    prefs(ctx).edit().putBoolean(KEY_ON, on).apply()
    if (on) {
      schedule(ctx)
      sample(ctx) {}
    } else {
      cancel(ctx)
      // A later turn-on starts again from the reading at that moment.
      prefs(ctx).edit().remove(KEY_LAST).apply()
    }
  }

  /** Steps per day (yyyy-MM-dd) counted so far. */
  fun days(ctx: Context): Map<String, Double> {
    val o = runCatching { JSONObject(prefs(ctx).getString(KEY_DAYS, "{}") ?: "{}") }.getOrElse { JSONObject() }
    val out = mutableMapOf<String, Double>()
    o.keys().forEach { k -> out[k] = o.optDouble(k, 0.0) }
    return out
  }

  /** When counting started, in ms, or null when it never did. */
  fun since(ctx: Context): Double? = prefs(ctx).getLong(KEY_SINCE, 0L).takeIf { it > 0 }?.toDouble()

  /**
   * Reads the step counter once and adds the new steps to today. Calls `done` on the main thread
   * when the reading is in, or after 8 seconds when the chip doesn't answer.
   */
  fun sample(ctx: Context, done: () -> Unit) {
    val app = ctx.applicationContext
    if (!isOn(app) || StepCounter.status(app) != "ok") {
      main.post(done)
      return
    }
    val sm = app.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    val sensor = sm?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    if (sm == null || sensor == null) {
      main.post(done)
      return
    }
    var finished = false
    lateinit var listener: SensorEventListener
    val finish = Runnable {
      if (finished) return@Runnable
      finished = true
      runCatching { sm.unregisterListener(listener) }
      done()
    }
    listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        val v = event.values.firstOrNull() ?: return
        record(app, v.toDouble())
        main.post(finish)
      }

      override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
    }
    val ok = runCatching { sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL, main) }.getOrDefault(false)
    if (!ok) {
      main.post(done)
      return
    }
    main.postDelayed(finish, 8_000L)
  }

  /** Adds the steps since the last reading to today. A smaller reading means the phone restarted. */
  @Synchronized
  private fun record(ctx: Context, counter: Double) {
    val p = prefs(ctx)
    val today = dayKey()
    val hadLast = p.contains(KEY_LAST)
    val last = p.getFloat(KEY_LAST, 0f).toDouble()
    val delta = when {
      !hadLast -> 0.0
      counter >= last -> counter - last
      else -> counter
    }
    val days = runCatching { JSONObject(p.getString(KEY_DAYS, "{}") ?: "{}") }.getOrElse { JSONObject() }
    // Ignore a jump no one could walk between two readings, such as a chip that was reset.
    if (delta in 0.0..100_000.0) days.put(today, days.optDouble(today, 0.0) + delta)
    // Keep the last 400 days.
    val keys = days.keys().asSequence().toList().sorted()
    if (keys.size > 400) keys.take(keys.size - 400).forEach { days.remove(it) }
    val edit = p.edit().putFloat(KEY_LAST, counter.toFloat()).putString(KEY_DAYS, days.toString())
    if (!hadLast && !p.contains(KEY_SINCE)) edit.putLong(KEY_SINCE, System.currentTimeMillis())
    edit.apply()
  }

  private fun pending(ctx: Context): PendingIntent {
    val intent = Intent(ctx, DailyReminderReceiver::class.java).setAction(ACTION_SAMPLE)
    return PendingIntent.getBroadcast(ctx, REQUEST, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** The next reading: at the next full hour, or at 23:57 when that comes first, so the day closes close to midnight. */
  private fun nextTime(): Long {
    val now = Calendar.getInstance()
    val hour = (now.clone() as Calendar).apply {
      add(Calendar.HOUR_OF_DAY, 1)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val close = (now.clone() as Calendar).apply {
      set(Calendar.HOUR_OF_DAY, 23)
      set(Calendar.MINUTE, 57)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    return if (close.after(now) && close.before(hour)) close.timeInMillis else hour.timeInMillis
  }

  fun schedule(ctx: Context) {
    if (!isOn(ctx)) return
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    // Not exact, to save battery; Android may move it by a few minutes.
    runCatching { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTime(), pending(ctx)) }
  }

  private fun cancel(ctx: Context) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    runCatching { am.cancel(pending(ctx)) }
  }

  /** From the alarm or the phone's restart: take a reading, then set the next alarm. */
  fun onAlarm(ctx: Context, receiver: BroadcastReceiver) {
    if (!isOn(ctx)) return
    val result = receiver.goAsync()
    sample(ctx) {
      schedule(ctx)
      result.finish()
    }
  }
}

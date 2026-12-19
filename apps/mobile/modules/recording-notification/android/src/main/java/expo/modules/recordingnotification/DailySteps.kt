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
import android.os.SystemClock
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
  /** Added in build 80: when the last reading was taken, so steps can be shared out between days. */
  private const val KEY_LAST_AT = "lastAt"
  /** Added in build 80: when a car or two-wheeler recording started; 0 when none is running. */
  private const val KEY_VEHICLE = "vehicle"
  /** A vehicle mark older than this is left over from a recording that never ended, and is ignored. */
  private const val VEHICLE_MAX_MS = 12 * 3_600_000L
  /** Readings further apart than this put all their steps on today, as before. */
  private const val SPREAD_MAX_MS = 7 * 24 * 3_600_000L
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
      prefs(ctx).edit().remove(KEY_LAST).remove(KEY_LAST_AT).apply()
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

  private var wantVehicle: Boolean? = null

  /**
   * While a car or two-wheeler recording runs, the phone's chip counts bumps and vibration as
   * steps. On: takes a reading first (steps before the trip count), then marks the trip.
   * Off: takes a reading while still marked (the trip's counts are dropped), then clears it.
   */
  fun setVehicle(ctx: Context, on: Boolean) {
    val app = ctx.applicationContext
    val marked = prefs(app).getLong(KEY_VEHICLE, 0L) > 0L
    if (wantVehicle == on && marked == on) return
    wantVehicle = on
    sample(app) {
      val want = wantVehicle ?: false
      prefs(app).edit().putLong(KEY_VEHICLE, if (want) System.currentTimeMillis() else 0L).apply()
    }
  }

  private fun calAt(ms: Long): Calendar = Calendar.getInstance().apply { timeInMillis = ms }

  /**
   * Shares steps out over the days between two readings, by time. The chip doesn't say when the
   * steps were taken, so the hours from midnight to 6 AM count for a tenth, as most people sleep then.
   */
  private fun spread(startMs: Long, endMs: Long, steps: Double): Map<String, Double> {
    val weights = linkedMapOf<String, Double>()
    val cal = Calendar.getInstance()
    val chunk = 10 * 60_000L
    var t = startMs
    while (t < endMs) {
      val end = minOf(endMs, t + chunk)
      cal.timeInMillis = t
      val w = (end - t).toDouble() * (if (cal.get(Calendar.HOUR_OF_DAY) < 6) 0.1 else 1.0)
      val k = dayKey(cal)
      weights[k] = (weights[k] ?: 0.0) + w
      t = end
    }
    val total = weights.values.sum()
    if (total <= 0.0) return mapOf(Pair(dayKey(), steps))
    return weights.mapValues { steps * it.value / total }
  }

  /**
   * Adds the steps since the last reading. A smaller reading means the phone restarted. When the
   * last reading was on an earlier day, the steps are shared out between the days, so steps walked
   * late last night don't land on today. Steps counted during a car or two-wheeler recording are left out.
   */
  @Synchronized
  private fun record(ctx: Context, counter: Double) {
    val p = prefs(ctx)
    val now = System.currentTimeMillis()
    val today = dayKey()
    val hadLast = p.contains(KEY_LAST)
    val last = p.getFloat(KEY_LAST, 0f).toDouble()
    val restarted = hadLast && counter < last
    val delta = when {
      !hadLast -> 0.0
      counter >= last -> counter - last
      else -> counter
    }
    val lastAt = p.getLong(KEY_LAST_AT, 0L)
    val vehicleAt = p.getLong(KEY_VEHICLE, 0L)
    val inVehicle = vehicleAt > 0L && now - vehicleAt in 0L..VEHICLE_MAX_MS
    // After a restart the chip only holds steps since the phone started.
    val from = if (restarted) maxOf(lastAt, now - SystemClock.elapsedRealtime()) else lastAt
    val days = runCatching { JSONObject(p.getString(KEY_DAYS, "{}") ?: "{}") }.getOrElse { JSONObject() }
    // Ignore a jump no one could walk between two readings, such as a chip that was reset.
    if (!inVehicle && delta in 0.0..100_000.0) {
      val parts =
        if (delta > 0.0 && from in 1L until now && now - from <= SPREAD_MAX_MS && dayKey(calAt(from)) != today) spread(from, now, delta)
        else mapOf(today to delta)
      parts.forEach { (k, v) -> days.put(k, days.optDouble(k, 0.0) + v) }
    }
    // Keep the last 400 days.
    val keys = days.keys().asSequence().toList().sorted()
    if (keys.size > 400) keys.take(keys.size - 400).forEach { days.remove(it) }
    val edit = p.edit().putFloat(KEY_LAST, counter.toFloat()).putLong(KEY_LAST_AT, now).putString(KEY_DAYS, days.toString())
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

package expo.modules.recordingnotification

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Daily reminders kept on the phone: each one fires at its hour and minute on the chosen days,
 * shows a notification that opens the app, and schedules its next time. They are kept in the
 * app's own preferences so they survive a restart of the phone or an app update.
 */
object DailyReminders {
  private const val PREFS = "tracking_app_reminders"
  private const val KEY = "list"
  // A new id, because Android keeps a channel's first importance and the first one was quieter.
  const val CHANNEL_ID = "daily_reminders_v2"
  const val ACTION_FIRE = "expo.modules.recordingnotification.REMINDER_FIRE"

  data class Reminder(val id: String, val hour: Int, val minute: Int, val title: String, val text: String, val days: List<Int>)

  private fun load(ctx: Context): MutableList<Reminder> {
    val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
    val arr = runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
    val out = mutableListOf<Reminder>()
    for (i in 0 until arr.length()) {
      val o = arr.optJSONObject(i) ?: continue
      val d = o.optJSONArray("days") ?: JSONArray()
      out.add(Reminder(o.optString("id"), o.optInt("hour"), o.optInt("minute"), o.optString("title"), o.optString("text"), (0 until d.length()).map { d.optInt(it) }))
    }
    return out
  }

  private fun save(ctx: Context, list: List<Reminder>) {
    val arr = JSONArray()
    list.forEach { r ->
      arr.put(JSONObject().put("id", r.id).put("hour", r.hour).put("minute", r.minute).put("title", r.title).put("text", r.text).put("days", JSONArray(r.days)))
    }
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, arr.toString()).apply()
  }

  fun list(ctx: Context): List<Reminder> = load(ctx)

  fun set(ctx: Context, r: Reminder) {
    val list = load(ctx).filter { it.id != r.id }.toMutableList()
    list.add(r)
    save(ctx, list)
    schedule(ctx, r)
  }

  fun cancel(ctx: Context, id: String) {
    save(ctx, load(ctx).filter { it.id != id })
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("next_$id").apply()
    alarms(ctx).cancel(pending(ctx, id))
  }

  fun rescheduleAll(ctx: Context) {
    load(ctx).forEach { schedule(ctx, it) }
  }

  fun fire(ctx: Context, id: String) {
    val r = load(ctx).firstOrNull { it.id == id } ?: return
    // Only on the chosen days (1 = Sunday to 7 = Saturday, as in Calendar); empty means every day.
    val today = Calendar.getInstance().get(Calendar.DAY_OF_WEEK)
    if (r.days.isEmpty() || r.days.contains(today)) notify(ctx, r)
    schedule(ctx, r)
  }

  /** Shows the reminder's notification now, so the person can see that notifications reach them. */
  fun test(ctx: Context, title: String, text: String) {
    notify(ctx, Reminder("test", 0, 0, title, text, emptyList()))
  }

  /** When the next reminder is set for, in milliseconds, or null when there is none. */
  fun nextAt(ctx: Context, id: String): Long? {
    val t = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("next_$id", 0L)
    return if (t > 0L && load(ctx).any { it.id == id }) t else null
  }

  /** Android 12 and later let people turn off exact alarms; below that they are always allowed. */
  fun canExact(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms(ctx).canScheduleExactAlarms()

  fun notificationsEnabled(ctx: Context): Boolean {
    val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (!manager.areNotificationsEnabled()) return false
    val channel = manager.getNotificationChannel(CHANNEL_ID)
    return channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE
  }

  private fun alarms(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  private fun pending(ctx: Context, id: String): PendingIntent {
    val intent = Intent(ctx, DailyReminderReceiver::class.java).setAction(ACTION_FIRE).putExtra("id", id)
    return PendingIntent.getBroadcast(ctx, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** The next time on one of the chosen days, at least a second from now. */
  private fun nextTime(r: Reminder): Long {
    val now = System.currentTimeMillis()
    val cal = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, r.hour)
      set(Calendar.MINUTE, r.minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    for (i in 0..7) {
      if (cal.timeInMillis > now + 1000 && (r.days.isEmpty() || r.days.contains(cal.get(Calendar.DAY_OF_WEEK)))) return cal.timeInMillis
      cal.add(Calendar.DAY_OF_YEAR, 1)
    }
    return cal.timeInMillis
  }

  private fun schedule(ctx: Context, r: Reminder) {
    val at = nextTime(r)
    val pi = pending(ctx, r.id)
    val am = alarms(ctx)
    // On time when Android allows exact alarms; otherwise within a ten-minute window, which
    // still fires while the phone dozes.
    val exact = canExact(ctx) && runCatching { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) }.isSuccess
    if (!exact) am.setWindow(AlarmManager.RTC_WAKEUP, at, 10 * 60_000L, pi)
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("next_${r.id}", at).apply()
  }

  private fun notify(ctx: Context, r: Reminder) {
    val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) == null) {
      runCatching { manager.deleteNotificationChannel("daily_reminders") }
      // High importance so the reminder pops up on the screen and makes a sound.
      manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Daily reminders", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Reminders for your daily plan and challenges"
      })
    }
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP) }
    val open = launch?.let { PendingIntent.getActivity(ctx, r.id.hashCode(), it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE) }
    // The module's minSdk is 26, so the channel builder is always there.
    val builder = Notification.Builder(ctx, CHANNEL_ID)
      .setSmallIcon(R.drawable.recording_notification_icon)
      .setContentTitle(r.title)
      .setContentText(r.text)
      .setStyle(Notification.BigTextStyle().bigText(r.text))
      .setAutoCancel(true)
      .setCategory(Notification.CATEGORY_REMINDER)
    if (open != null) builder.setContentIntent(open)
    runCatching { manager.notify(0x5200 + (r.id.hashCode() and 0xFFF), builder.build()) }
  }
}

/** Receives the alarm for one reminder, and the phone's restart to set them again. */
class DailyReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      DailyReminders.ACTION_FIRE -> intent.getStringExtra("id")?.let { DailyReminders.fire(context, it) }
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
      "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> DailyReminders.rescheduleAll(context)
    }
  }
}

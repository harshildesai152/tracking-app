package expo.modules.recordingnotification

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class ShowOptions : Record {
  @Field val title: String = ""
  @Field val text: String = ""
  @Field val paused: Boolean = false
  /** Recorded time so far, without pauses, in milliseconds. */
  @Field val elapsedMs: Double = 0.0
  /** Short text for the status bar chip on Android 16 and later; when empty the chip shows the timer. */
  @Field val chip: String = ""
  /** Name of the expo-location task whose service notification this one replaces. */
  @Field val taskName: String = ""
  @Field val color: String = "#4F7B00"
  @Field val pauseLabel: String = "Pause"
  @Field val resumeLabel: String = "Resume"
  @Field val openLabel: String = "Open app"
}

class ReminderOptions : Record {
  @Field val id: String = ""
  @Field val hour: Int = 18
  @Field val minute: Int = 0
  @Field val title: String = ""
  @Field val text: String = ""
  /** 1 = Sunday to 7 = Saturday; empty means every day. */
  @Field val days: List<Int> = emptyList()
  @Field val extraDates: List<String> = emptyList()
  @Field val skipDates: List<String> = emptyList()
}

class CalendarEventOptions : Record {
  @Field val title: String = ""
  @Field val description: String = ""
  @Field val begin: Double = 0.0
  @Field val end: Double = 0.0
  /** An iCalendar repeat rule, such as FREQ=WEEKLY;BYDAY=TU,WE; empty for a single event. */
  @Field val rrule: String = ""
}

/**
 * The notification shown while a recording runs: live time, distance and climb, a Pause or
 * Resume button and Open app. It takes the place of the location service's own notification
 * so only one shows, and asks Android 16 and later to show it as a live update in the status bar.
 */
class RecordingNotificationModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var postedId: Int? = null
  private var last: ShowOptions? = null

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("The app is not ready yet.")

  private val manager: NotificationManager
    get() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  override fun definition() = ModuleDefinition {
    Name("RecordingNotification")
    Events("onAction")

    OnCreate { register() }

    OnDestroy {
      unregister()
      // The buttons can't reach the app any more, so leave only Open app on the notification.
      val opts = last
      if (opts != null) runCatching { post(opts, withActions = false) }
    }

    Function("setReminder") { o: ReminderOptions ->
      DailyReminders.set(context, DailyReminders.Reminder(
          o.id, o.hour.coerceIn(0, 23), o.minute.coerceIn(0, 59), o.title, o.text, o.days.filter { it in 1..7 },
          o.extraDates.filter { it.length == 10 }, o.skipDates.filter { it.length == 10 },
        ))
      Unit
    }

    Function("cancelReminder") { id: String ->
      DailyReminders.cancel(context, id)
      Unit
    }

    Function("reminderIds") {
      DailyReminders.list(context).map { it.id }
    }

    Function("rescheduleReminders") {
      DailyReminders.rescheduleAll(context)
      Unit
    }

    Function("reminderStatus") { id: String ->
      mapOf(
        "nextAt" to DailyReminders.nextAt(context, id)?.toDouble(),
        "exact" to DailyReminders.canExact(context),
        "notifications" to DailyReminders.notificationsEnabled(context),
      )
    }

    Function("testReminder") { title: String, text: String ->
      DailyReminders.test(context, title, text)
      Unit
    }

    // Opens the phone's calendar app with the event filled in; the person saves it there.
    Function("openCalendarEvent") { o: CalendarEventOptions ->
      val intent = Intent(Intent.ACTION_INSERT)
        .setData(android.provider.CalendarContract.Events.CONTENT_URI)
        .putExtra(android.provider.CalendarContract.Events.TITLE, o.title)
        .putExtra(android.provider.CalendarContract.Events.DESCRIPTION, o.description)
        .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, o.begin.toLong())
        .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, o.end.toLong())
        .putExtra(android.provider.CalendarContract.Events.HAS_ALARM, 1)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (o.rrule.isNotEmpty()) intent.putExtra(android.provider.CalendarContract.Events.RRULE, o.rrule)
      runCatching { context.startActivity(intent) }.isSuccess
    }

    Function("openExactAlarmSettings") {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, android.net.Uri.parse("package:${context.packageName}"))
      else
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${context.packageName}"))
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      runCatching { context.startActivity(intent) }.isSuccess
    }

    // Steps from the phone's step counter sensor during a recording (added in 0.2.25).
    // Music playing in another app (added in 0.2.27).
    Function("musicAccess") { MediaControl.hasAccess(context) }
    Function("musicNowPlaying") { MediaControl.nowPlaying(context) }
    Function("musicCommand") { cmd: String, positionMs: Double -> MediaControl.command(context, cmd, positionMs) }
    Function("openMusicAccessSettings") { MediaControl.openAccessSettings(context) }
    Function("openAppSettings") { MediaControl.openAppSettings(context) }
    Function("openMusicPlayer") { MediaControl.openPlayer(context) }

    // Share cards (added in 0.2.30).
    Function("saveImageToGallery") { path: String, name: String -> ShareImage.save(context, path, name) }
    Function("shareImageToApp") { contentUri: String, packageName: String -> ShareImage.shareTo(context, contentUri, packageName) }

    Function("stepSensorStatus") { StepCounter.status(context) }
    Function("startSteps") { StepCounter.start(context) }
    Function("setStepsPaused") { p: Boolean -> StepCounter.setPaused(p); Unit }
    Function("stepCount") { StepCounter.count() }
    Function("stopSteps") { StepCounter.stop() }

    // All-day steps for the daily step goal (added in 0.2.38).
    Function("setDailyStepsOn") { on: Boolean -> DailySteps.setOn(context, on); Unit }
    Function("dailyStepsOn") { DailySteps.isOn(context) }
    Function("dailySteps") { DailySteps.days(context) }
    Function("dailyStepsSince") { DailySteps.since(context) }
    Function("setDailyStepsVehicle") { on: Boolean -> DailySteps.setVehicle(context, on); Unit }
    // Added in build 71: the phone's own clock-face time picker. Resolves minutes after midnight, or -1 when closed.
    AsyncFunction("pickTime") { hour: Int, minute: Int, is24: Boolean, dark: Boolean, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(-1)
        return@AsyncFunction
      }
      var done = false
      val theme = if (dark) android.R.style.Theme_DeviceDefault_Dialog_Alert else android.R.style.Theme_DeviceDefault_Light_Dialog_Alert
      val dialog = android.app.TimePickerDialog(activity, theme, { _, h, m ->
        if (!done) {
          done = true
          promise.resolve(h * 60 + m)
        }
      }, hour, minute, is24 || android.text.format.DateFormat.is24HourFormat(activity))
      dialog.setOnDismissListener {
        if (!done) {
          done = true
          promise.resolve(-1)
        }
      }
      dialog.show()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("sampleDailySteps") { promise: Promise -> DailySteps.sample(context) { promise.resolve(DailySteps.days(context)) } }

    Function("show") { options: ShowOptions ->
      last = options
      post(options, withActions = true)
      Unit
    }

    Function("hide") {
      last = null
      val id = postedId
      postedId = null
      if (id != null) runCatching { manager.cancel(id) }
      runCatching { manager.cancel(OWN_ID) }
      Unit
    }

    /** Whether notifications are allowed for the app at all. */
    Function("areEnabled") {
      manager.areNotificationsEnabled()
    }

    /**
     * "unsupported" below Android 16; "off" when the user has turned live updates off for the app;
     * "shown" when the recording notification is showing as a live update right now; otherwise "allowed".
     */
    Function("liveUpdateStatus") {
      if (Build.VERSION.SDK_INT < 36) "unsupported"
      else if (!canPostPromoted()) "off"
      else if (isPromotedNow()) "shown"
      else "allowed"
    }

    Function("openLiveUpdateSettings") {
      val action = if (Build.VERSION.SDK_INT >= 36) "android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS" else Settings.ACTION_APP_NOTIFICATION_SETTINGS
      openSettings(action) || openSettings(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
    }
  }

  private fun canPostPromoted(): Boolean =
    runCatching { NotificationManager::class.java.getMethod("canPostPromotedNotifications").invoke(manager) as Boolean }.getOrDefault(false)

  /** Whether the system promoted the notification we posted (FLAG_PROMOTED_ONGOING, Android 16). */
  private fun isPromotedNow(): Boolean {
    val id = postedId ?: return false
    return runCatching {
      val flag = Notification::class.java.getField("FLAG_PROMOTED_ONGOING").getInt(null)
      manager.activeNotifications.any { it.id == id && (it.notification.flags and flag) != 0 }
    }.getOrDefault(false)
  }

  private fun openSettings(action: String): Boolean = try {
    val intent = Intent(action)
      .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
    true
  } catch (e: ActivityNotFoundException) {
    false
  }

  private fun register() {
    if (receiver != null) return
    val ctx = appContext.reactContext?.applicationContext ?: return
    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        val action = intent.getStringExtra(EXTRA_ACTION) ?: return
        sendEvent("onAction", mapOf("action" to action))
      }
    }
    ContextCompat.registerReceiver(ctx, r, IntentFilter(actionName(ctx)), ContextCompat.RECEIVER_NOT_EXPORTED)
    receiver = r
  }

  private fun unregister() {
    val r = receiver ?: return
    receiver = null
    runCatching { appContext.reactContext?.applicationContext?.unregisterReceiver(r) }
  }

  private fun actionName(ctx: Context) = ctx.packageName + ".RECORDING_ACTION"

  private fun ensureChannel() {
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Recording", NotificationManager.IMPORTANCE_DEFAULT).apply {
      description = "Shows the time and distance while an activity is being recorded."
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
    }
    manager.createNotificationChannel(channel)
  }

  /** The id of the location service's notification, so ours can replace it. */
  private fun serviceNotificationId(taskName: String): Int? {
    if (taskName.isEmpty()) return null
    return runCatching {
      manager.activeNotifications.firstOrNull {
        val n = it.notification
        (n.flags and Notification.FLAG_FOREGROUND_SERVICE) != 0 &&
          n.channelId != CHANNEL_ID &&
          n.channelId?.endsWith(":$taskName") == true
      }?.id
    }.getOrNull()
  }

  private fun post(o: ShowOptions, withActions: Boolean) {
    val ctx = context
    ensureChannel()

    val serviceId = serviceNotificationId(o.taskName)
    val id = serviceId ?: postedId ?: OWN_ID
    if (postedId != null && postedId != id) runCatching { manager.cancel(postedId!!) }
    postedId = id

    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    val immutable = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val openIntent = launch?.let { PendingIntent.getActivity(ctx, REQ_OPEN, it, immutable) }

    val color = runCatching { Color.parseColor(o.color) }.getOrDefault(Color.parseColor("#4F7B00"))
    val builder = Notification.Builder(ctx, CHANNEL_ID)
      .setSmallIcon(R.drawable.recording_notification_icon)
      .setContentTitle(o.title)
      .setContentText(o.text)
      .setColor(color)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(if (Build.VERSION.SDK_INT >= 30) "workout" else Notification.CATEGORY_PROGRESS)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      // Big text is one of the styles Android allows for live updates, and shows the whole line.
      .setStyle(Notification.BigTextStyle().bigText(o.text))

    if (openIntent != null) builder.setContentIntent(openIntent)

    if (o.paused) {
      builder.setUsesChronometer(false).setShowWhen(false)
    } else {
      builder
        .setWhen(System.currentTimeMillis() - o.elapsedMs.toLong())
        .setShowWhen(true)
        .setUsesChronometer(true)
    }

    if (withActions && receiver != null) {
      val action = if (o.paused) "resume" else "pause"
      val intent = Intent(actionName(ctx)).setPackage(ctx.packageName).putExtra(EXTRA_ACTION, action)
      val pending = PendingIntent.getBroadcast(ctx, if (o.paused) REQ_RESUME else REQ_PAUSE, intent, immutable)
      builder.addAction(Notification.Action.Builder(null, if (o.paused) o.resumeLabel else o.pauseLabel, pending).build())
    }
    if (openIntent != null) {
      builder.addAction(Notification.Action.Builder(null, o.openLabel, openIntent).build())
    }

    // Live update in the status bar on Android 16 and later. The calls go through reflection so
    // the module also builds against older Android SDKs; on older phones they do nothing.
    if (Build.VERSION.SDK_INT >= 36) {
      builder.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
      runCatching {
        Notification.Builder::class.java.getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType).invoke(builder, true)
      }
      // Text on the chip next to the clock, such as "0:08h". Some phones show the chip only with text.
      if (o.chip.isNotEmpty()) {
        runCatching {
          Notification.Builder::class.java.getMethod("setShortCriticalText", String::class.java).invoke(builder, o.chip)
        }
        builder.addExtras(Bundle().apply { putString("android.shortCriticalText", o.chip) })
      }
    }

    manager.notify(id, builder.build())
  }

  companion object {
    private const val CHANNEL_ID = "recording-live"
    private const val OWN_ID = 48_170
    private const val EXTRA_ACTION = "action"
    private const val REQ_OPEN = 9101
    private const val REQ_PAUSE = 9102
    private const val REQ_RESUME = 9103
  }
}

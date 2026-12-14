package expo.modules.recordingnotification

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.util.Base64
import android.view.KeyEvent
import androidx.core.app.NotificationManagerCompat
import java.io.ByteArrayOutputStream

/**
 * Turned on by the person under Android's "Notification access". The app reads no
 * notifications; Android asks for this access before it lets an app see which music app is
 * playing and control it. The service has nothing to do itself.
 */
class MusicListener : NotificationListenerService()

/**
 * Shows and controls music playing in another app (Spotify, YouTube Music and the like).
 * With notification access it reads the song and controls that app directly. Without it,
 * Play, Pause, Next and Previous are sent as media button presses, like a headset's buttons,
 * which most music apps follow, but the song and its time can't be read.
 */
object MediaControl {
  private var artKey: String? = null
  private var artData: String? = null

  fun hasAccess(context: Context): Boolean =
    NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

  private fun controller(context: Context): MediaController? {
    if (!hasAccess(context)) return null
    return try {
      val msm = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return null
      val list = msm.getActiveSessions(ComponentName(context, MusicListener::class.java))
        .filter { it.packageName != context.packageName }
      list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: list.firstOrNull()
    } catch (e: SecurityException) {
      null
    } catch (e: RuntimeException) {
      null
    }
  }

  private fun appLabel(context: Context, pkg: String): String =
    try {
      val pm = context.packageManager
      pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (e: Exception) {
      pkg
    }

  private fun artwork(key: String, meta: MediaMetadata?): String? {
    if (key == artKey) return artData
    artKey = key
    artData = null
    val bmp = meta?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
      ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_ART)
      ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
      ?: return null
    artData = try {
      val small = Bitmap.createScaledBitmap(bmp, 160, (160f * bmp.height / bmp.width.coerceAtLeast(1)).toInt().coerceIn(1, 320), true)
      val out = ByteArrayOutputStream()
      small.compress(Bitmap.CompressFormat.JPEG, 80, out)
      "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    } catch (e: Exception) {
      null
    }
    return artData
  }

  /** What is playing in another app now. Without access, only whether any music is playing. */
  fun nowPlaying(context: Context): Map<String, Any?> {
    val access = hasAccess(context)
    val c = controller(context)
    if (c == null) {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      return mapOf(
        "access" to access,
        "found" to false,
        "anyPlaying" to (audio?.isMusicActive == true),
      )
    }
    val meta = c.metadata
    val state = c.playbackState
    val playing = state?.state == PlaybackState.STATE_PLAYING
    var position = state?.position ?: 0L
    if (playing && state != null && state.lastPositionUpdateTime > 0) {
      position += ((SystemClock.elapsedRealtime() - state.lastPositionUpdateTime) * state.playbackSpeed).toLong()
    }
    val duration = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
    if (duration > 0) position = position.coerceIn(0L, duration)
    val actions = state?.actions ?: 0L
    val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
    val artist = meta?.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
    return mapOf(
      "access" to true,
      "found" to true,
      "anyPlaying" to playing,
      "app" to appLabel(context, c.packageName),
      "packageName" to c.packageName,
      "title" to title,
      "artist" to artist,
      "playing" to playing,
      "positionMs" to position.toDouble(),
      "durationMs" to duration.toDouble(),
      "canSeek" to ((actions and PlaybackState.ACTION_SEEK_TO) != 0L),
      "canNext" to ((actions and PlaybackState.ACTION_SKIP_TO_NEXT) != 0L),
      "canPrevious" to ((actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0L),
      "artwork" to artwork(c.packageName + "|" + title + "|" + artist, meta),
    )
  }

  private fun pressKey(context: Context, code: Int) {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    val now = SystemClock.uptimeMillis()
    audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0))
    audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0))
  }

  /** Sends play, pause, toggle, next, previous or seek to the other app. Returns false if nothing could be sent. */
  fun command(context: Context, cmd: String, positionMs: Double): Boolean {
    val c = controller(context)
    if (c != null) {
      val t = c.transportControls
      when (cmd) {
        "play" -> t.play()
        "pause" -> t.pause()
        "toggle" -> if (c.playbackState?.state == PlaybackState.STATE_PLAYING) t.pause() else t.play()
        "next" -> t.skipToNext()
        "previous" -> t.skipToPrevious()
        "seek" -> t.seekTo(positionMs.toLong().coerceAtLeast(0L))
        else -> return false
      }
      return true
    }
    val code = when (cmd) {
      "play" -> KeyEvent.KEYCODE_MEDIA_PLAY
      "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE
      "toggle" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
      "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
      "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
      else -> return false
    }
    return try {
      pressKey(context, code)
      true
    } catch (e: Exception) {
      false
    }
  }

  /** Opens Android's notification access page, on this app's own switch where the phone allows it. */
  fun openAccessSettings(context: Context): Boolean {
    val component = ComponentName(context, MusicListener::class.java).flattenToString()
    val tries = mutableListOf<Intent>()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      tries.add(Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component))
    }
    tries.add(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    for (i in tries) {
      try {
        context.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
      } catch (e: ActivityNotFoundException) {
        // Try the next page.
      } catch (e: SecurityException) {
        // Try the next page.
      }
    }
    return false
  }

  /** Opens this app's own page in Android settings, where "Allow restricted settings" is on Android 13 and later. */
  fun openAppSettings(context: Context): Boolean =
    try {
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
          .setData(android.net.Uri.fromParts("package", context.packageName, null))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
      true
    } catch (e: Exception) {
      false
    }

  /** Opens the music app that is playing, on its own player page where it offers one. */
  fun openPlayer(context: Context): Boolean {
    val c = controller(context) ?: return false
    val pi = c.sessionActivity
    if (pi != null) {
      try {
        val options = if (Build.VERSION.SDK_INT >= 34) {
          android.app.ActivityOptions.makeBasic()
            .setPendingIntentBackgroundActivityStartMode(android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
            .toBundle()
        } else {
          null
        }
        pi.send(context, 0, null, null, null, null, options)
        return true
      } catch (e: Exception) {
        // Fall back to the app's start page.
      }
    }
    val intent = context.packageManager.getLaunchIntentForPackage(c.packageName) ?: return false
    return try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    } catch (e: Exception) {
      false
    }
  }
}

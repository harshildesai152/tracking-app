package expo.modules.recordingnotification

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.SystemClock
import android.provider.Settings
import android.view.KeyEvent

/**
 * Controls music playing in another app (Spotify, YouTube Music and the like) with media
 * button presses, like a headset's buttons, which most music apps follow.
 *
 * Since 0.2.28 the app no longer asks for notification access: Google Play Protect blocks
 * installing apps from outside the Play Store that ask for it. So the song name and its time
 * can't be read, and seek isn't possible; only whether some music is playing is known.
 */
object MediaControl {
  fun hasAccess(context: Context): Boolean = false

  /** Whether any music is playing; the song itself can't be read without notification access. */
  fun nowPlaying(context: Context): Map<String, Any?> {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    return mapOf(
      "access" to false,
      "found" to false,
      "anyPlaying" to (audio?.isMusicActive == true),
    )
  }

  private fun pressKey(context: Context, code: Int) {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    val now = SystemClock.uptimeMillis()
    audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0))
    audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0))
  }

  /** Sends play, pause, toggle, next or previous to the music app. Returns false if nothing could be sent. */
  fun command(context: Context, cmd: String, positionMs: Double): Boolean {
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

  /** Notification access is no longer used, so there is no page to open. */
  fun openAccessSettings(context: Context): Boolean = false

  /** Opens this app's own page in Android settings. */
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

  /** Without notification access the playing app isn't known, so it can't be opened. */
  fun openPlayer(context: Context): Boolean = false
}

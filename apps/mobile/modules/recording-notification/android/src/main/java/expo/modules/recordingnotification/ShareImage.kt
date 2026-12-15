package expo.modules.recordingnotification

import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File

/**
 * Share cards (added in 0.2.30): saves a card picture to the phone's Pictures folder and hands it
 * to one app, such as Instagram or Facebook, through that app's own share screen. No permission
 * is needed on Android 10 and later; older phones get null and use the general share sheet.
 */
object ShareImage {
  /** Copies a PNG from the app's cache into Pictures/Tracking App. Returns its content address, or null. */
  fun save(context: Context, path: String, name: String): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    val file = File(Uri.parse(path).path ?: path)
    if (!file.exists()) return null
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, name)
      put(MediaStore.Images.Media.MIME_TYPE, "image/png")
      put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Tracking App")
      put(MediaStore.Images.Media.IS_PENDING, 1)
    }
    val uri = try {
      resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
    } catch (e: Exception) {
      null
    } ?: return null
    return try {
      resolver.openOutputStream(uri)?.use { out -> file.inputStream().use { it.copyTo(out) } } ?: throw IllegalStateException()
      values.clear()
      values.put(MediaStore.Images.Media.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
      uri.toString()
    } catch (e: Exception) {
      runCatching { resolver.delete(uri, null, null) }
      null
    }
  }

  /** Opens one app's share screen with a saved picture. Returns false when that app isn't installed. */
  fun shareTo(context: Context, contentUri: String, packageName: String): Boolean {
    val intent = Intent(Intent.ACTION_SEND).apply {
      type = "image/png"
      putExtra(Intent.EXTRA_STREAM, Uri.parse(contentUri))
      setPackage(packageName)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    return try {
      context.startActivity(intent)
      true
    } catch (e: ActivityNotFoundException) {
      false
    } catch (e: SecurityException) {
      false
    }
  }
}

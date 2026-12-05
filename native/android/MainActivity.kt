package @CHANNEL@

import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
// BEGIN PHOTOS
import android.graphics.Bitmap
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.os.Build
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import kotlin.concurrent.thread
import kotlin.math.max
import kotlin.math.roundToInt
// END PHOTOS
// BEGIN RECORDING
import android.content.Intent
import android.content.pm.PackageManager
import androidx.media3.common.util.UnstableApi
// END RECORDING

// BEGIN RECORDING
@UnstableApi
// END RECORDING
// BEGIN PLAYBACK_ACTIVITY
class MainActivity : com.ryanheise.audioservice.AudioServiceActivity() {
// END PLAYBACK_ACTIVITY
// BEGIN CORE_ACTIVITY
class MainActivity : io.flutter.embedding.android.FlutterActivity() {
// END CORE_ACTIVITY
// BEGIN RECORDING
    private val studio by lazy { StudioAudio(this) }

    override fun onStop() {
        super.onStop()
        runCatching { studio.pause() }
    }

    override fun onDestroy() {
        studio.discard()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == StudioAudio.microphoneRequest) studio.permission(results.firstOrNull() == PackageManager.PERMISSION_GRANTED)
    }

    @Deprecated("System document picker result")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        super.onActivityResult(code, result, data)
        if (code == StudioAudio.fileRequest) studio.selection(result, data?.data)
    }

// END RECORDING
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
// BEGIN RECORDING
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "@CHANNEL@/audio")
            .setMethodCallHandler(studio::handle)
// END RECORDING
// BEGIN PHOTOS
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "@CHANNEL@/photos")
            .setMethodCallHandler { call, result ->
                if (call.method != "convertHeic") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                val bytes = call.arguments as? ByteArray
                if (bytes == null || bytes.size !in 16..20_971_520 || Build.VERSION.SDK_INT < 28) {
                    result.error("photo_decode", "HEIF is unavailable", null)
                    return@setMethodCallHandler
                }
                thread(name = "foundation-photo-decode") {
                    try {
                        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, info, _ ->
                            val (width, height) = info.size.width to info.size.height
                            check(!info.isAnimated)
                            check(width in 1..16384 && height in 1..16384 && width.toLong() * height <= 64_000_000)
                            val scale = minOf(1.0, 2048.0 / max(width, height))
                            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
                            decoder.setTargetSize(max(1, (width * scale).roundToInt()), max(1, (height * scale).roundToInt()))
                        }
                        val encoded = try {
                            ByteArrayOutputStream().use { output ->
                                check(bitmap.compress(Bitmap.CompressFormat.JPEG, 96, output))
                                output.toByteArray()
                            }
                        } finally {
                            bitmap.recycle()
                        }
                        runOnUiThread { result.success(encoded) }
                    } catch (_: Exception) {
                        runOnUiThread { result.error("photo_decode", "HEIF conversion failed", null) }
                    }
                }
            }
// END PHOTOS
    }
}

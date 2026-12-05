package @CHANNEL@

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

internal class FoundationProtectedAudio(context: Context) {
    private val manager = context.getSystemService(AudioManager::class.java)
    private val handler = Handler(Looper.getMainLooper())
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
    private val focusListener = AudioManager.OnAudioFocusChangeListener {
        if (it < 0) handler.post { stop() }
    }
    private val focus = if (Build.VERSION.SDK_INT >= 26) AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(attrs).setOnAudioFocusChangeListener(focusListener, handler).build() else null
    private var owner: String? = null
    private var player: MediaPlayer? = null
    private var reply: MethodChannel.Result? = null
    private var hasFocus = false
    private val expires = Runnable { stop() }

    fun handle(call: MethodCall, result: MethodChannel.Result) {
        val requestedOwner = call.argument<String>("owner")
        when (call.method) {
            "play" -> {
                val bytes = call.argument<ByteArray>("bytes")
                val lease = call.argument<Number>("leaseMs")?.toLong()
                if (requestedOwner?.length != 24 || bytes == null || bytes.size !in 1..26_214_400 || lease == null || lease !in 1..259_200_000) {
                    result.error("invalid_protected_audio", null, null)
                } else {
                    play(requestedOwner, bytes, lease, result)
                }
            }
            "renew" -> {
                val lease = call.argument<Number>("leaseMs")?.toLong()
                if (requestedOwner != null && owner == requestedOwner && lease != null && lease in 1..259_200_000) schedule(lease)
                result.success(null)
            }
            "isPlaying" -> result.success(requestedOwner != null && owner == requestedOwner && reply == null && player?.isPlaying == true)
            "stop" -> { if (requestedOwner != null && owner == requestedOwner) stop(); result.success(null) }
            else -> result.notImplemented()
        }
    }

    @Suppress("DEPRECATION")
    private fun acquireFocus(): Boolean {
        val granted = if (Build.VERSION.SDK_INT >= 26 && focus != null) {
            manager.requestAudioFocus(focus)
        } else {
            manager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        }
        hasFocus = granted == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        return hasFocus
    }

    private fun play(requestedOwner: String, bytes: ByteArray, lease: Long, result: MethodChannel.Result) {
        stop()
        val deadline = SystemClock.elapsedRealtime() + lease
        reply = result
        owner = requestedOwner
        try {
            val next = MediaPlayer()
            player = next
            next.setAudioAttributes(attrs)
            next.setDataSource(object : MediaDataSource() {
                override fun getSize() = bytes.size.toLong()
                override fun close() {}
                override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
                    if (position < 0 || position >= bytes.size) return -1
                    val start = position.toInt()
                    val length = minOf(size, bytes.size - start)
                    bytes.copyInto(buffer, offset, start, start + length)
                    return length
                }
            })
            next.setOnPreparedListener {
                if (player === it) {
                    val remaining = deadline - SystemClock.elapsedRealtime()
                    try {
                        check(remaining > 0 && acquireFocus())
                        it.start()
                        schedule(remaining)
                        reply?.success(null)
                        reply = null
                    } catch (_: Exception) { stop() }
                }
            }
            next.setOnErrorListener { current, _, _ ->
                if (player === current) stop()
                true
            }
            next.setOnCompletionListener { if (player === it) stop() }
            schedule(lease)
            next.prepareAsync()
        } catch (_: Exception) { stop() }
    }

    private fun schedule(lease: Long) {
        handler.removeCallbacks(expires)
        handler.postDelayed(expires, lease)
    }

    @Suppress("DEPRECATION")
    fun stop() {
        handler.removeCallbacks(expires)
        player?.release()
        player = null
        owner = null
        if (hasFocus) {
            if (Build.VERSION.SDK_INT >= 26 && focus != null) manager.abandonAudioFocusRequest(focus)
            else manager.abandonAudioFocus(focusListener)
            hasFocus = false
        }
        reply?.error("protected_audio_unavailable", null, null)
        reply = null
    }
}

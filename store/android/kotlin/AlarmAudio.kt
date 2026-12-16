package __PACKAGE__

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.app.NotificationManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper

/**
 * Plays the in-app alarm on the ALARM audio stream (not media), so it follows the alarm volume
 * and is as loud as a normal alarm. If the alarm volume is set very low it is lifted to a
 * minimum for the ring and put back afterwards.
 */
object AlarmAudio {
    private const val MIN_FRACTION = 0.7f
    private var player: MediaPlayer? = null
    private var savedVol = -1
    private val handler = Handler(Looper.getMainLooper())

    private var savedFilter = -1

    /** Lets the alarm through Do Not Disturb (needs the one-time "Do Not Disturb access" permission). */
    fun allowThrough(ctx: Context) {
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (!nm.isNotificationPolicyAccessGranted) return
            val f = nm.currentInterruptionFilter
            if (f != NotificationManager.INTERRUPTION_FILTER_ALL && savedFilter < 0) {
                savedFilter = f
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
            }
        } catch (e: Exception) {}
    }

    fun restoreFilter(ctx: Context) {
        if (savedFilter < 0) return
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.isNotificationPolicyAccessGranted) nm.setInterruptionFilter(savedFilter)
        } catch (e: Exception) {}
        savedFilter = -1
    }

    @Synchronized
    fun play(ctx: Context, sound: String, vol: Int, fadeSecs: Int) {
        stop(ctx)
        allowThrough(ctx)
        try {
            val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            val cur = am.getStreamVolume(AudioManager.STREAM_ALARM)
            val want = Math.ceil(max * MIN_FRACTION.toDouble()).toInt()
            if (cur < want) {
                savedVol = cur
                try { am.setStreamVolume(AudioManager.STREAM_ALARM, want, 0) } catch (e: Exception) { savedVol = -1 }
            }
            val mp = MediaPlayer()
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            val id = ctx.resources.getIdentifier("snd_" + sound.lowercase(), "raw", ctx.packageName)
            val rid = if (id != 0) id else ctx.resources.getIdentifier("snd_sunrise", "raw", ctx.packageName)
            if (rid != 0) {
                val afd = ctx.resources.openRawResourceFd(rid)
                mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
            } else {
                val uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM)
                    ?: android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE)
                mp.setDataSource(ctx, uri)
            }
            mp.isLooping = true
            val target = vol.coerceIn(30, 100) / 100f
            val start = if (fadeSecs > 0) target * 0.12f else target
            mp.setVolume(start, start)
            mp.prepare()
            mp.start()
            player = mp
            if (fadeSecs > 0) fade(mp, start, target, fadeSecs * 1000L)
        } catch (e: Exception) {
            player = null
        }
    }

    private fun fade(mp: MediaPlayer, from: Float, to: Float, ms: Long) {
        val begin = System.currentTimeMillis()
        val step = object : Runnable {
            override fun run() {
                if (player !== mp) return
                val f = ((System.currentTimeMillis() - begin).toFloat() / ms).coerceIn(0f, 1f)
                val v = from + (to - from) * f
                try { mp.setVolume(v, v) } catch (e: Exception) { return }
                if (f < 1f) handler.postDelayed(this, 400)
            }
        }
        handler.postDelayed(step, 400)
    }

    @Synchronized
    fun stop(ctx: Context) {
        handler.removeCallbacksAndMessages(null)
        try { player?.stop() } catch (e: Exception) {}
        try { player?.release() } catch (e: Exception) {}
        player = null
        if (savedVol >= 0) {
            try {
                val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                am.setStreamVolume(AudioManager.STREAM_ALARM, savedVol, 0)
            } catch (e: Exception) {}
            savedVol = -1
        }
        restoreFilter(ctx)
    }
}

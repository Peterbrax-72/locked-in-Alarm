package __PACKAGE__

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Safety net for ringing. As soon as an alarm fires it plays the phone's alarm tone and vibrates,
 * and posts a full-screen notification that opens the app over the lock screen. When the web UI
 * loads it calls stopRing() and takes over with the user's chosen sound and the snooze screen.
 * If the UI never loads, this keeps ringing for 10 minutes or until Dismiss is tapped.
 */
class RingService : Service() {
    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private val handler = Handler(Looper.getMainLooper())

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopRinging()
            stopSelf()
            return START_NOT_STICKY
        }
        val extras = intent?.extras
        AlarmStore.log(this, "ring service started")
        val label = extras?.getString("ring_label") ?: "Alarm"
        val sound = extras?.getString("ring_sound") ?: "Beacon"
        val vol = extras?.getInt("ring_vol", 80) ?: 80
        val vib = extras?.getBoolean("ring_vib", true) ?: true
        val snoozes = extras?.getInt("ring_snoozes", 0) ?: 0
        val fadeSecs = (extras?.getInt("ring_fade", 30) ?: 30).let { if (snoozes > 0) minOf(it, 8) else it }

        val notification = buildNotification(label, extras)
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIF_ID, notification)
            }
        } catch (e: Exception) {
            AlarmStore.log(this, "startForeground FAILED: " + e.javaClass.simpleName + " " + e.message)
            // Keep going: still try to play and vibrate even if the system refused the notification.
        }

        stopRinging()
        play(sound, vol, vib, fadeSecs)
        handler.postDelayed({
            stopRinging()
            stopSelf()
        }, 10 * 60 * 1000L)
        return START_NOT_STICKY
    }

    private fun pendingFlags(): Int =
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)

    @Suppress("DEPRECATION")
    private fun buildNotification(label: String, extras: Bundle?): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel(CHANNEL, "Alarms", NotificationManager.IMPORTANCE_HIGH)
            ch.description = "Rings when an alarm goes off"
            ch.setSound(null, null)
            ch.enableVibration(false)
            try { ch.setBypassDnd(true) } catch (e: Exception) {}
            ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            nm.createNotificationChannel(ch)
        }
        val open = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        if (extras != null) open.putExtras(extras)
        val openPi = PendingIntent.getActivity(this, 1, open, pendingFlags())
        val stopPi = PendingIntent.getService(
            this, 2, Intent(this, RingService::class.java).setAction(ACTION_STOP), pendingFlags()
        )
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
        return b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(label)
            .setContentText("Your alarm is ringing")
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(openPi)
            .setFullScreenIntent(openPi, true)
            .addAction(0, "Dismiss", stopPi)
            .build()
    }

    private fun play(sound: String, vol: Int, vib: Boolean, fadeSecs: Int) {
        AlarmAudio.allowThrough(this)
        if (vib) startVibration()
        if (sound == "Silent") return
        try {
            val mp = MediaPlayer()
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            // The built-in sounds are shipped as files so the chosen one rings even when the app is closed.
            // Sounds you added yourself live inside the app, so they fall back to Sunrise here.
            val name = "snd_" + (if (sound.startsWith("file:")) "sunrise" else sound.lowercase())
            val id = resources.getIdentifier(name, "raw", packageName)
            if (id != 0) {
                val afd = resources.openRawResourceFd(id)
                mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
            } else {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                mp.setDataSource(this, uri)
            }
            mp.isLooping = true
            val target = vol.coerceIn(10, 100) / 100f
            val start = if (fadeSecs > 0) target * 0.12f else target
            mp.setVolume(start, start)
            mp.prepare()
            mp.start()
            player = mp
            if (fadeSecs > 0) fadeIn(mp, start, target, fadeSecs * 1000L)
        } catch (e: Exception) {
            AlarmStore.log(this, "sound FAILED: " + e.javaClass.simpleName + " " + e.message)
            player = null
        }
    }

    private fun fadeIn(mp: MediaPlayer, from: Float, to: Float, ms: Long) {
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

    @Suppress("DEPRECATION")
    private fun startVibration() {
        val v: Vibrator = if (Build.VERSION.SDK_INT >= 31) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        vibrator = v
        val pattern = longArrayOf(0, 250, 120, 250, 700)
        if (Build.VERSION.SDK_INT >= 26) {
            v.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } else {
            v.vibrate(pattern, 0)
        }
    }

    private fun stopRinging() {
        handler.removeCallbacksAndMessages(null)
        try {
            player?.stop()
        } catch (e: Exception) {
        }
        player?.release()
        player = null
        vibrator?.cancel()
        vibrator = null
        AlarmAudio.restoreFilter(this)
    }

    override fun onDestroy() {
        stopRinging()
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "unsnooze_alarm"
        private const val NOTIF_ID = 4242
        private const val ACTION_STOP = "__PACKAGE__.STOP"

        fun start(ctx: Context, extras: Bundle?) {
            val i = Intent(ctx, RingService::class.java)
            if (extras != null) i.putExtras(extras)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, RingService::class.java))
        }
    }
}

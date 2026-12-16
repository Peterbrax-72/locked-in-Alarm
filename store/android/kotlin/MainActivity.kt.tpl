package __PACKAGE__
__IMPORTS__
import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.AlarmClock
import android.provider.Settings
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject

/**
 * Replaces the generated MainActivity. Adds a small bridge (window.UnsnoozeNative) that lets the
 * web UI hand its alarm times to AlarmManager, and shows the app over the lock screen when an
 * alarm opens it.
 */
class MainActivity : __SUPER__() {
    private var web: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        volumeControlStream = AudioManager.STREAM_ALARM
        if (captureRing(intent)) showOverLockScreen()
        askPermissions()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (captureRing(intent)) {
            showOverLockScreen()
            web?.evaluateJavascript("window.__unsnoozeRing && window.__unsnoozeRing()", null)
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        web = webView
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.settings.setSupportZoom(false)
        webView.settings.builtInZoomControls = false
        webView.settings.displayZoomControls = false
        webView.addJavascriptInterface(Bridge(applicationContext), "UnsnoozeNative")
    }

    /** Remembers which alarm opened the app so the UI can ring it. Returns true if this intent came from an alarm. */
    private fun captureRing(i: Intent?): Boolean {
        if (i == null) return false
        val id = i.getStringExtra("ring_id") ?: return false
        val o = JSONObject()
        o.put("id", id)
        o.put("label", i.getStringExtra("ring_label") ?: "Alarm")
        o.put("ts", i.getLongExtra("ring_ts", 0L))
        o.put("snooze", i.getBooleanExtra("ring_snooze", false))
        o.put("snoozes", i.getIntExtra("ring_snoozes", 0))
        o.put("lost", i.getIntExtra("ring_lost", 0))
        o.put("sound", i.getStringExtra("ring_sound") ?: "Beacon")
        o.put("vol", i.getIntExtra("ring_vol", 80))
        o.put("vib", i.getBooleanExtra("ring_vib", true))
        pending = o.toString()
        i.removeExtra("ring_id")
        return true
    }

    @Suppress("DEPRECATION")
    private fun showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
    }

    private fun askPermissions() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7)
        }
        run {
            val nm = getSystemService(NotificationManager::class.java)
            val prefs = getSharedPreferences("unsnooze", Context.MODE_PRIVATE)
            if (!nm.isNotificationPolicyAccessGranted && !prefs.getBoolean("asked_dnd", false)) {
                prefs.edit().putBoolean("asked_dnd", true).apply()
                try { startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) } catch (e: Exception) {}
            }
        }
        if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(NotificationManager::class.java)
            val prefs = getSharedPreferences("unsnooze", Context.MODE_PRIVATE)
            if (!nm.canUseFullScreenIntent() && !prefs.getBoolean("asked_fsi", false)) {
                prefs.edit().putBoolean("asked_fsi", true).apply()
                try {
                    startActivity(
                        Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName"))
                    )
                } catch (e: Exception) {
                }
            }
        }
    }

    /** Methods the web UI can call as window.UnsnoozeNative.xxx(). They run on a background thread. */
    class Bridge(private val ctx: Context) {
        @JavascriptInterface
        fun sync(json: String) {
            AlarmStore.save(ctx, json)
            AlarmStore.schedule(ctx, System.currentTimeMillis())
        }

        @JavascriptInterface
        fun snooze(json: String) = AlarmStore.scheduleSnooze(ctx, json)

        @JavascriptInterface
        fun cancelSnooze() = AlarmStore.cancelSnooze(ctx)

        @JavascriptInterface
        fun stopRing() = RingService.stop(ctx)

        /** Plays a built-in sound on the alarm stream (alarm volume, loud). */
        @JavascriptInterface
        fun playAlarm(sound: String, vol: Int, fadeSecs: Int) = AlarmAudio.play(ctx, sound, vol, fadeSecs)

        @JavascriptInterface
        fun stopAlarm() = AlarmAudio.stop(ctx)

        /** Report for the "Check alarms" button. */
        @JavascriptInterface
        fun diag(): String = AlarmStore.diag(ctx)

        /** Rings through the real alarm path in [secs] seconds, to test with the app closed. */
        @JavascriptInterface
        fun testRing(secs: Int) {
            val j = JSONObject()
            j.put("id", "check"); j.put("label", "Alarm check"); j.put("ts", System.currentTimeMillis() + secs * 1000L)
            j.put("snoozes", 0); j.put("lost", 0); j.put("sound", "Sunrise"); j.put("vol", 80); j.put("vib", true); j.put("fade", 0)
            AlarmStore.scheduleSnooze(ctx, j.toString())
        }

        /** Time (ms) of the next alarm set in another clock app, or 0 if there is none. */
        @JavascriptInterface
        fun nextClockAlarm(): Long = AlarmStore.nextOtherAlarm(ctx)

        @JavascriptInterface
        fun openClock() {
            try {
                ctx.startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) {
            }
        }

        @JavascriptInterface
        fun pendingRing(): String {
            val p = pending
            pending = ""
            return p
        }
    }

    companion object {
        @Volatile
        var pending: String = ""
    }
}

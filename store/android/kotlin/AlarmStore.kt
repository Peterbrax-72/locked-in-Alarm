package __PACKAGE__

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Keeps the upcoming alarm times that the web UI sends and schedules them with AlarmManager.
 * The UI sends every enabled alarm with its next ~14 days of ring times, so the chain keeps
 * going (and survives a reboot) even if the app is never opened again.
 */
object AlarmStore {
    private const val PREFS = "unsnooze"
    private const val KEY = "alarms"
    private const val REQ_NEXT = 100
    private const val REQ_SNOOZE = 101
    private const val REQ_SHOW = 102

    private fun flags(): Int =
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)

    private fun alarmManager(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    fun save(ctx: Context, json: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
    }

    private fun load(ctx: Context): JSONArray = try {
        JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"))
    } catch (e: Exception) {
        JSONArray()
    }

    private fun showIntent(ctx: Context): PendingIntent =
        PendingIntent.getActivity(ctx, REQ_SHOW, Intent(ctx, MainActivity::class.java), flags())

    private fun ringIntent(ctx: Context, o: JSONObject, ts: Long, snooze: Boolean, snoozes: Int, lost: Int): Intent =
        Intent(ctx, AlarmReceiver::class.java).apply {
            putExtra("ring_id", o.optString("id"))
            putExtra("ring_label", o.optString("label", "Alarm"))
            putExtra("ring_ts", ts)
            putExtra("ring_snooze", snooze)
            putExtra("ring_snoozes", snoozes)
            putExtra("ring_lost", lost)
            putExtra("ring_sound", o.optString("sound", "Beacon"))
            putExtra("ring_vol", o.optInt("vol", 80))
            putExtra("ring_vib", o.optBoolean("vib", true))
            putExtra("ring_fade", o.optInt("fade", 30))
        }

    /** Schedules the earliest stored ring time that is later than [after]. */
    fun schedule(ctx: Context, after: Long) {
        val am = alarmManager(ctx)
        val arr = load(ctx)
        var bestTs = Long.MAX_VALUE
        var best: JSONObject? = null
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val times = o.optJSONArray("times") ?: continue
            for (j in 0 until times.length()) {
                val t = times.optLong(j)
                if (t > after && t < bestTs) {
                    bestTs = t
                    best = o
                }
            }
        }
        val pick = best
        if (pick == null) {
            am.cancel(PendingIntent.getBroadcast(ctx, REQ_NEXT, Intent(ctx, AlarmReceiver::class.java), flags()))
            return
        }
        val pi = PendingIntent.getBroadcast(ctx, REQ_NEXT, ringIntent(ctx, pick, bestTs, false, 0, 0), flags())
        am.setAlarmClock(AlarmManager.AlarmClockInfo(bestTs, showIntent(ctx)), pi)
    }

    /** One extra alarm for the end of a snooze. Carries the snooze count so the UI can pick up where it left off. */
    fun scheduleSnooze(ctx: Context, json: String) {
        val o = try {
            JSONObject(json)
        } catch (e: Exception) {
            return
        }
        val ts = o.optLong("ts", 0L)
        if (ts <= System.currentTimeMillis()) return
        val pi = PendingIntent.getBroadcast(
            ctx, REQ_SNOOZE, ringIntent(ctx, o, ts, true, o.optInt("snoozes"), o.optInt("lost")), flags()
        )
        alarmManager(ctx).setAlarmClock(AlarmManager.AlarmClockInfo(ts, showIntent(ctx)), pi)
    }

    /** Removes our own next-alarm entry, so the system's next alarm clock can only be one from another app. */
    fun cancelNext(ctx: Context) {
        alarmManager(ctx).cancel(PendingIntent.getBroadcast(ctx, REQ_NEXT, Intent(ctx, AlarmReceiver::class.java), flags()))
    }

    /**
     * Android does not let apps read the Clock app's alarm list. The only thing it shares is the
     * next alarm. We pause our own alarm, read it, and put ours back. Returns 0 if there is none.
     */
    fun nextOtherAlarm(ctx: Context): Long {
        cancelNext(ctx)
        val t = try {
            alarmManager(ctx).nextAlarmClock?.triggerTime ?: 0L
        } catch (e: Exception) {
            0L
        }
        schedule(ctx, System.currentTimeMillis())
        return t
    }

    fun cancelSnooze(ctx: Context) {
        alarmManager(ctx).cancel(PendingIntent.getBroadcast(ctx, REQ_SNOOZE, Intent(ctx, AlarmReceiver::class.java), flags()))
    }
}

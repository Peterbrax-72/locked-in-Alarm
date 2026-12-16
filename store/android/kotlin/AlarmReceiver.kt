package __PACKAGE__

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Fires when AlarmManager says it is time. Starts the ring service and schedules the next alarm. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        AlarmStore.log(context, "alarm fired: " + (intent.getStringExtra("ring_label") ?: "?"))
        val ts = intent.getLongExtra("ring_ts", System.currentTimeMillis())
        try {
            RingService.start(context, intent.extras)
        } catch (e: Exception) {
            AlarmStore.log(context, "ring service FAILED: " + e.javaClass.simpleName + " " + e.message)
            // Last resort: open the app directly so the UI can ring.
            try {
                val open = Intent(context, MainActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                if (intent.extras != null) open.putExtras(intent.extras!!)
                context.startActivity(open)
            } catch (e2: Exception) {}
        }
        AlarmStore.schedule(context, maxOf(ts, System.currentTimeMillis()))
    }
}

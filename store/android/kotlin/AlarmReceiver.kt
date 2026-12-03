package __PACKAGE__

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Fires when AlarmManager says it is time. Starts the ring service and schedules the next alarm. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val ts = intent.getLongExtra("ring_ts", System.currentTimeMillis())
        RingService.start(context, intent.extras)
        AlarmStore.schedule(context, maxOf(ts, System.currentTimeMillis()))
    }
}

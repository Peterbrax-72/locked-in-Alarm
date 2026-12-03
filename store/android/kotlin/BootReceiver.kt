package __PACKAGE__

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Re-arms the next alarm after a reboot or an app update. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        AlarmStore.schedule(context, System.currentTimeMillis())
    }
}

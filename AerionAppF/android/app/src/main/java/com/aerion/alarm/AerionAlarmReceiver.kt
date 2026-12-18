package com.aerion.alarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import androidx.core.content.ContextCompat

class AerionAlarmReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_TRIGGER_ALARM = "com.aerion.alarm.TRIGGER_MEDICATION_ALARM"
        const val ACTION_NOTIFICATION_MARK_TAKEN = "com.aerion.alarm.NOTIF_MARK_TAKEN"
        const val ACTION_NOTIFICATION_SNOOZE = "com.aerion.alarm.NOTIF_SNOOZE"
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_NOTIFICATION_MARK_TAKEN -> {
                val alarmId = intent.getStringExtra(AerionAlarmSoundService.EXTRA_ALARM_ID) ?: return
                val notifId = intent.getIntExtra(
                    AerionAlarmSoundService.EXTRA_NOTIFICATION_ID,
                    AerionAlarmSoundService.NOTIFICATION_ID,
                )
                val manager =
                    context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                manager?.cancel(notifId)
                AerionAlarmStore.applyMarkTakenAction(context, alarmId)
                return
            }

            ACTION_NOTIFICATION_SNOOZE -> {
                val alarmId = intent.getStringExtra(AerionAlarmSoundService.EXTRA_ALARM_ID) ?: return
                val medName =
                    intent.getStringExtra(AerionAlarmSoundService.EXTRA_MED_NAME) ?: "Medication Reminder"
                val dosageType =
                    intent.getStringExtra(AerionAlarmSoundService.EXTRA_DOSAGE_TYPE) ?: "Reminder"
                val notifId = intent.getIntExtra(
                    AerionAlarmSoundService.EXTRA_NOTIFICATION_ID,
                    AerionAlarmSoundService.NOTIFICATION_ID,
                )
                val manager =
                    context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                manager?.cancel(notifId)
                AerionAlarmStore.applySnoozeAction(context, alarmId, medName, dosageType, 5)
                return
            }
        }

        val alarmId = intent.getStringExtra(AerionAlarmSoundService.EXTRA_ALARM_ID) ?: return
        val medName =
            intent.getStringExtra(AerionAlarmSoundService.EXTRA_MED_NAME) ?: "Medication Reminder"
        val dosageType =
            intent.getStringExtra(AerionAlarmSoundService.EXTRA_DOSAGE_TYPE) ?: "Reminder"
        val time = intent.getStringExtra(AerionAlarmSoundService.EXTRA_TIME) ?: "08:00"
        val reminderType =
            intent.getStringExtra(AerionAlarmSoundService.EXTRA_REMINDER_TYPE) ?: "alarm"
        val isSnooze = intent.getBooleanExtra(AerionAlarmSoundService.EXTRA_IS_SNOOZE, false)

        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "Aerion:AlarmReceiverWakeLock",
        )
        wakeLock?.acquire(15_000L)

        try {
            // Re-arm daily / weekly repeat automatically when triggered on regular schedule
            if (!isSnooze) {
                val stored = AerionAlarmStore.loadList(context).firstOrNull { it.id == alarmId }
                if (stored != null &&
                    stored.isEnabled &&
                    (stored.repeatMode == "daily" || stored.repeatMode == "weekly")
                ) {
                    val nextTrigger = AerionAlarmStore.computeNextTriggerMillis(
                        stored.time,
                        stored.repeatMode,
                        stored.repeatDays,
                        System.currentTimeMillis() + 65_000L,
                    )
                    AerionAlarmStore.scheduleAlarmTrigger(context, stored, nextTrigger)
                }
            }

            if (reminderType == "notification") {
                AerionAlarmSoundService.postReminderNotification(
                    context = context,
                    alarmId = alarmId,
                    medName = medName,
                    dosageType = dosageType,
                    time = time,
                )
                return
            }

            val serviceIntent = Intent(context, AerionAlarmSoundService::class.java).apply {
                action = AerionAlarmSoundService.ACTION_START
                putExtra(AerionAlarmSoundService.EXTRA_ALARM_ID, alarmId)
                putExtra(AerionAlarmSoundService.EXTRA_MED_NAME, medName)
                putExtra(AerionAlarmSoundService.EXTRA_DOSAGE_TYPE, dosageType)
                putExtra(AerionAlarmSoundService.EXTRA_TIME, time)
                putExtra(AerionAlarmSoundService.EXTRA_REMINDER_TYPE, reminderType)
            }
            try {
                ContextCompat.startForegroundService(context, serviceIntent)
            } catch (_: Exception) {
                AerionAlarmSoundService.postFallbackNotification(
                    context = context,
                    alarmId = alarmId,
                    medName = medName,
                    dosageType = dosageType,
                    time = time,
                )
            }
        } finally {
            if (wakeLock?.isHeld == true) {
                try {
                    wakeLock.release()
                } catch (_: Exception) {
                }
            }
        }
    }
}

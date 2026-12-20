package com.aerion.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.aerion.MainActivity
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import kotlin.math.abs

data class StoredAlarmItem(
    val id: String,
    val name: String,
    val dosageType: String,
    val time: String,
    val isEnabled: Boolean,
    val reminderType: String = "alarm", // "alarm" | "notification"
    val repeatMode: String = "daily",   // "once" | "daily" | "weekly"
    val repeatDays: List<Int> = emptyList(), // 0=Sun..6=Sat
)

object AerionAlarmStore {
    private const val PREFS_NAME = "aerion_alarm_store_v1"
    private const val KEY_ALARMS_JSON = "medications_json"
    private const val KEY_PENDING_ACTIONS = "pending_actions_json"
    private const val KEY_FIRED_TIMES = "alarm_fired_times_json"
    private const val KEY_ADHERENCE_EVENTS = "medication_adherence_events_json"
    private const val KEY_THREE_DAY_HISTORY = "medication_alarm_3day_history_json"
    private const val SNOOZE_EXTRA_OFFSET = 500_000_000
    private const val THREE_DAY_WINDOW_MS = 3L * 24L * 60L * 60L * 1000L

    fun saveList(context: Context, list: List<StoredAlarmItem>) {
        val arr = JSONArray()
        for (item in list) {
            val obj = JSONObject()
            obj.put("id", item.id)
            obj.put("name", item.name)
            obj.put("dosageType", item.dosageType)
            obj.put("time", item.time)
            obj.put("isEnabled", item.isEnabled)
            obj.put("reminderType", item.reminderType)
            obj.put("repeatMode", item.repeatMode)
            val daysArr = JSONArray()
            for (d in item.repeatDays) {
                daysArr.put(d)
            }
            obj.put("repeatDays", daysArr)
            arr.put(obj)
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ALARMS_JSON, arr.toString())
            .apply()
    }

    fun loadList(context: Context): List<StoredAlarmItem> {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_ALARMS_JSON, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val result = mutableListOf<StoredAlarmItem>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isEmpty()) continue
                val daysList = mutableListOf<Int>()
                val daysArr = obj.optJSONArray("repeatDays")
                if (daysArr != null) {
                    for (j in 0 until daysArr.length()) {
                        val d = daysArr.optInt(j, -1)
                        if (d in 0..6) {
                            daysList.add(d)
                        }
                    }
                }
                result.add(
                    StoredAlarmItem(
                        id = id,
                        name = obj.optString("name", "Medication"),
                        dosageType = obj.optString("dosageType", "Reminder"),
                        time = obj.optString("time", "08:00"),
                        isEnabled = obj.optBoolean("isEnabled", true),
                        reminderType = "alarm",
                        repeatMode = obj.optString("repeatMode", "daily")
                            .takeIf { it == "once" || it == "daily" || it == "weekly" } ?: "daily",
                        repeatDays = daysList,
                    )
                )
            }
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun recordPendingAction(context: Context, actionObj: JSONObject) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_ACTIONS, null)
        val arr = try {
            if (raw.isNullOrEmpty()) JSONArray() else JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
        arr.put(actionObj)
        prefs.edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply()
    }

    fun consumePendingActions(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_ACTIONS, "[]") ?: "[]"
        prefs.edit().remove(KEY_PENDING_ACTIONS).apply()
        return raw
    }

    private fun appendAdherenceEvent(context: Context, eventObj: JSONObject) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_ADHERENCE_EVENTS, null)
        val arr = try {
            if (raw.isNullOrEmpty()) JSONArray() else JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
        arr.put(eventObj)

        // Also store inside rolling 3-day persistent history inside app storage
        val nowMs = System.currentTimeMillis()
        val cutoffMs = nowMs - THREE_DAY_WINDOW_MS
        val rawHist = prefs.getString(KEY_THREE_DAY_HISTORY, null)
        val histArr = try {
            if (rawHist.isNullOrEmpty()) JSONArray() else JSONArray(rawHist)
        } catch (_: Exception) {
            JSONArray()
        }
        val pruned = JSONArray()
        for (i in 0 until histArr.length()) {
            val item = histArr.optJSONObject(i) ?: continue
            if (item.optLong("completedAtMs", 0L) >= cutoffMs) {
                pruned.put(item)
            }
        }
        pruned.put(eventObj)

        prefs.edit()
            .putString(KEY_ADHERENCE_EVENTS, arr.toString())
            .putString(KEY_THREE_DAY_HISTORY, pruned.toString())
            .apply()
    }

    fun getThreeDayHistory(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val nowMs = System.currentTimeMillis()
        val cutoffMs = nowMs - THREE_DAY_WINDOW_MS
        val rawHist = prefs.getString(KEY_THREE_DAY_HISTORY, "[]") ?: "[]"
        return try {
            val histArr = JSONArray(rawHist)
            val pruned = JSONArray()
            for (i in 0 until histArr.length()) {
                val item = histArr.optJSONObject(i) ?: continue
                if (item.optLong("completedAtMs", 0L) >= cutoffMs) {
                    pruned.put(item)
                }
            }
            if (pruned.length() != histArr.length()) {
                prefs.edit().putString(KEY_THREE_DAY_HISTORY, pruned.toString()).apply()
            }
            pruned.toString()
        } catch (_: Exception) {
            "[]"
        }
    }

    fun consumeAdherenceEvents(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_ADHERENCE_EVENTS, "[]") ?: "[]"
        prefs.edit().remove(KEY_ADHERENCE_EVENTS).apply()
        return raw
    }

    fun recordAlarmFired(context: Context, id: String, firedAtMs: Long = System.currentTimeMillis()) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_FIRED_TIMES, null)
        val map = try {
            if (raw.isNullOrEmpty()) JSONObject() else JSONObject(raw)
        } catch (_: Exception) {
            JSONObject()
        }
        map.put(id, firedAtMs)
        prefs.edit().putString(KEY_FIRED_TIMES, map.toString()).apply()
    }

    private fun popAlarmFiredAt(context: Context, id: String): Long? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_FIRED_TIMES, null) ?: return null
        return try {
            val map = JSONObject(raw)
            if (!map.has(id)) return null
            val ts = map.optLong(id, 0L)
            map.remove(id)
            prefs.edit().putString(KEY_FIRED_TIMES, map.toString()).apply()
            if (ts > 0L) ts else null
        } catch (_: Exception) {
            null
        }
    }

    fun formatHHmm(millis: Long): String {
        val cal = Calendar.getInstance().apply { timeInMillis = millis }
        val h = cal.get(Calendar.HOUR_OF_DAY)
        val m = cal.get(Calendar.MINUTE)
        return String.format("%02d:%02d", h, m)
    }

    fun stableRequestCode(id: String, snooze: Boolean = false): Int {
        val base = (abs(id.hashCode()) % 400_000_000) + 1000
        return if (snooze) base + SNOOZE_EXTRA_OFFSET else base
    }

    fun computeNextTriggerMillis(
        hhmm: String,
        repeatMode: String = "daily",
        repeatDays: List<Int> = emptyList(),
        nowMillis: Long = System.currentTimeMillis(),
    ): Long {
        val parts = hhmm.split(":")
        val hour = parts.getOrNull(0)?.toIntOrNull()?.coerceIn(0, 23) ?: 8
        val minute = parts.getOrNull(1)?.toIntOrNull()?.coerceIn(0, 59) ?: 0

        if (repeatMode == "weekly" && repeatDays.isNotEmpty()) {
            val validDays = repeatDays.filter { it in 0..6 }.toSet()
            if (validDays.isNotEmpty()) {
                for (offset in 0..7) {
                    val candidate = Calendar.getInstance().apply {
                        timeInMillis = nowMillis
                        add(Calendar.DAY_OF_YEAR, offset)
                        set(Calendar.HOUR_OF_DAY, hour)
                        set(Calendar.MINUTE, minute)
                        set(Calendar.SECOND, 0)
                        set(Calendar.MILLISECOND, 0)
                    }
                    // Calendar.SUNDAY == 1 .. Calendar.SATURDAY == 7 -> 0..6 matching JS Date.getDay()
                    val dayZeroBased = candidate.get(Calendar.DAY_OF_WEEK) - 1
                    if (validDays.contains(dayZeroBased) && candidate.timeInMillis > nowMillis) {
                        return candidate.timeInMillis
                    }
                }
            }
        }

        val cal = Calendar.getInstance().apply {
            timeInMillis = nowMillis
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (cal.timeInMillis <= nowMillis) {
            cal.add(Calendar.DAY_OF_YEAR, 1)
        }
        return cal.timeInMillis
    }

    fun scheduleAlarmTrigger(context: Context, item: StoredAlarmItem, triggerAtMillis: Long? = null) {
        if (!item.isEnabled) {
            cancelAlarmTrigger(context, item.id)
            return
        }

        val triggerMs = triggerAtMillis
            ?: computeNextTriggerMillis(item.time, item.repeatMode, item.repeatDays)
        scheduleTriggerInternal(
            context = context,
            item = item,
            triggerMs = triggerMs,
            isSnooze = false,
        )
    }

    private fun scheduleTriggerInternal(
        context: Context,
        item: StoredAlarmItem,
        triggerMs: Long,
        isSnooze: Boolean,
    ) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

        val receiverIntent = Intent(context, AerionAlarmReceiver::class.java).apply {
            action = AerionAlarmReceiver.ACTION_TRIGGER_ALARM
            putExtra(AerionAlarmSoundService.EXTRA_ALARM_ID, item.id)
            putExtra(AerionAlarmSoundService.EXTRA_MED_NAME, item.name)
            putExtra(AerionAlarmSoundService.EXTRA_DOSAGE_TYPE, item.dosageType)
            putExtra(AerionAlarmSoundService.EXTRA_TIME, item.time)
            putExtra(AerionAlarmSoundService.EXTRA_REMINDER_TYPE, item.reminderType)
            putExtra(AerionAlarmSoundService.EXTRA_REPEAT_MODE, item.repeatMode)
            putExtra(AerionAlarmSoundService.EXTRA_IS_SNOOZE, isSnooze)
        }

        val receiverPending = PendingIntent.getBroadcast(
            context,
            stableRequestCode(item.id, snooze = isSnooze),
            receiverIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val showIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val showPending = PendingIntent.getActivity(
            context,
            stableRequestCode(item.id, snooze = isSnooze) + 1,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        scheduleExactOrFallback(
            alarmManager = alarmManager,
            triggerMs = triggerMs,
            showPending = showPending,
            receiverPending = receiverPending,
            useAlarmClock = true,
        )
    }

    /**
     * Snoozes by +5 minutes, updates stored time on the list + schedules 5 min ahead,
     * and queues a sync action so the UI page updates automatically.
     */
    fun applySnoozeAction(
        context: Context,
        id: String,
        fallbackName: String,
        fallbackDosage: String,
        delayMinutes: Int = 5,
    ): String {
        val nowMs = System.currentTimeMillis()
        val snoozeAtMs = nowMs + (delayMinutes.coerceAtLeast(1) * 60_000L)
        val newHHmm = formatHHmm(snoozeAtMs)

        val current = loadList(context).toMutableList()
        val idx = current.indexOfFirst { it.id == id }
        val updatedItem = if (idx >= 0) {
            val next = current[idx].copy(time = newHHmm, isEnabled = true)
            current[idx] = next
            saveList(context, current)
            next
        } else {
            StoredAlarmItem(
                id = id,
                name = fallbackName,
                dosageType = fallbackDosage,
                time = newHHmm,
                isEnabled = true,
                reminderType = "alarm",
                repeatMode = "once",
            )
        }

        // Replace main/snooze trigger cleanly with the 5-minute snoozed trigger
        cancelAlarmTrigger(context, id)
        scheduleTriggerInternal(
            context = context,
            item = updatedItem,
            triggerMs = snoozeAtMs,
            isSnooze = true,
        )

        recordPendingAction(
            context,
            JSONObject().apply {
                put("action", "snooze")
                put("id", id)
                put("time", newHHmm)
                put("updatedAt", nowMs)
            },
        )
        appendAdherenceEvent(
            context,
            JSONObject().apply {
                put("medicationId", id)
                put("medicationName", updatedItem.name)
                put("dosageType", updatedItem.dosageType)
                put("scheduledTime", updatedItem.time)
                put("action", "snoozed")
                put("onTime", false)
                put("delayMinutes", delayMinutes.toDouble())
                put("completedAtMs", nowMs)
                put("source", "alarm")
            },
        )
        AerionAlarmModule.emitStateChanged()
        return newHHmm
    }

    /**
     * Marks an alarm/notification as taken:
     * - Single ('once') reminders are automatically deleted from store and canceled.
     * - Repeating ('daily' / 'weekly') reminders stay active and keep their upcoming schedule armed.
     */
    fun applyMarkTakenAction(context: Context, id: String) {
        val nowMs = System.currentTimeMillis()
        val current = loadList(context)
        val target = current.firstOrNull { it.id == id }
        val firedAtMs = popAlarmFiredAt(context, id) ?: nowMs
        val delayMs = (nowMs - firedAtMs).coerceAtLeast(0L)
        val delayMinutes = delayMs / 60_000.0
        // Stopping a completed medication alarm counts as completed on time per app spec
        val onTime = true

        appendAdherenceEvent(
            context,
            JSONObject().apply {
                put("medicationId", id)
                put("medicationName", target?.name ?: "Medication")
                put("dosageType", target?.dosageType ?: "Reminder")
                put("scheduledTime", target?.time ?: formatHHmm(firedAtMs))
                put("action", "taken")
                put("onTime", onTime)
                put("delayMinutes", Math.round(delayMinutes * 10.0) / 10.0)
                put("completedAtMs", nowMs)
                put("source", "alarm")
            },
        )

        if (target != null && target.repeatMode == "once") {
            val nextList = current.filterNot { it.id == id }
            saveList(context, nextList)
            cancelAlarmTrigger(context, id)
            recordPendingAction(
                context,
                JSONObject().apply {
                    put("action", "delete")
                    put("id", id)
                    put("updatedAt", System.currentTimeMillis())
                },
            )
            AerionAlarmModule.emitStateChanged()
            return
        }

        if (target != null && target.isEnabled) {
            val nextTrigger = computeNextTriggerMillis(
                target.time,
                target.repeatMode,
                target.repeatDays,
                System.currentTimeMillis() + 65_000L,
            )
            scheduleAlarmTrigger(context, target, nextTrigger)
        }
    }

    private fun scheduleExactOrFallback(
        alarmManager: AlarmManager,
        triggerMs: Long,
        showPending: PendingIntent,
        receiverPending: PendingIntent,
        useAlarmClock: Boolean,
    ) {
        val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }

        if (canExact) {
            try {
                if (useAlarmClock) {
                    val info = AlarmManager.AlarmClockInfo(triggerMs, showPending)
                    alarmManager.setAlarmClock(info, receiverPending)
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        triggerMs,
                        receiverPending,
                    )
                } else {
                    alarmManager.setExact(
                        AlarmManager.RTC_WAKEUP,
                        triggerMs,
                        receiverPending,
                    )
                }
                return
            } catch (_: SecurityException) {
                // Fall back gracefully if OEM restricts exact scheduling
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    triggerMs,
                    receiverPending,
                )
            } else {
                alarmManager.set(
                    AlarmManager.RTC_WAKEUP,
                    triggerMs,
                    receiverPending,
                )
            }
        } catch (_: Exception) {
        }
    }

    fun cancelAlarmTrigger(context: Context, id: String) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        for (snooze in listOf(false, true)) {
            val intent = Intent(context, AerionAlarmReceiver::class.java).apply {
                action = AerionAlarmReceiver.ACTION_TRIGGER_ALARM
            }
            val pending = PendingIntent.getBroadcast(
                context,
                stableRequestCode(id, snooze = snooze),
                intent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
            )
            if (pending != null) {
                alarmManager.cancel(pending)
                pending.cancel()
            }
        }
    }

    fun syncAll(context: Context, nextList: List<StoredAlarmItem>) {
        val previous = loadList(context)
        val nextEnabledIds = nextList.filter { it.isEnabled }.map { it.id }.toSet()

        for (old in previous) {
            if (!nextEnabledIds.contains(old.id)) {
                cancelAlarmTrigger(context, old.id)
            }
        }

        saveList(context, nextList)
        for (item in nextList) {
            if (item.isEnabled) {
                scheduleAlarmTrigger(context, item)
            } else {
                cancelAlarmTrigger(context, item.id)
            }
        }
    }

    fun cancelAll(context: Context) {
        val previous = loadList(context)
        for (item in previous) {
            cancelAlarmTrigger(context, item.id)
        }
        saveList(context, emptyList())
    }

    fun rescheduleStoredAlarms(context: Context) {
        val list = loadList(context)
        for (item in list) {
            if (item.isEnabled) {
                scheduleAlarmTrigger(context, item)
            }
        }
    }
}

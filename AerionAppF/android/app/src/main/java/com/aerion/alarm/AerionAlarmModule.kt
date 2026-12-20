package com.aerion.alarm

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference

class AerionAlarmModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    companion object {
        const val EVENT_STATE_CHANGED = "AerionAlarmStateChanged"
        private var activeReactCtx: WeakReference<ReactApplicationContext>? = null

        fun emitStateChanged() {
            val ctx = activeReactCtx?.get() ?: return
            try {
                if (ctx.hasActiveReactInstance()) {
                    ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit(EVENT_STATE_CHANGED, null)
                }
            } catch (_: Exception) {
            }
        }
    }

    init {
        activeReactCtx = WeakReference(reactCtx)
    }

    override fun getName(): String = "AerionAlarm"

    @ReactMethod
    fun addListener(_eventName: String) {
        // Required for React Native NativeEventEmitter compatibility
    }

    @ReactMethod
    fun removeListeners(_count: Int) {
        // Required for React Native NativeEventEmitter compatibility
    }

    @ReactMethod
    fun syncAlarms(medications: ReadableArray, promise: Promise) {
        try {
            val items = mutableListOf<StoredAlarmItem>()
            for (i in 0 until medications.size()) {
                val map = medications.getMap(i) ?: continue
                val parsed = parseItem(map) ?: continue
                items.add(parsed)
            }
            AerionAlarmStore.syncAll(reactCtx.applicationContext, items)
            promise.resolve(true)
        } catch (err: Exception) {
            promise.reject("AERION_ALARM_SYNC_ERR", err.message, err)
        }
    }

    @ReactMethod
    fun scheduleAlarm(medication: ReadableMap, promise: Promise) {
        try {
            val parsed = parseItem(medication)
            if (parsed == null) {
                promise.resolve(null)
                return
            }
            val current = AerionAlarmStore.loadList(reactCtx.applicationContext)
                .filterNot { it.id == parsed.id }
                .toMutableList()
            current.add(parsed)
            AerionAlarmStore.saveList(reactCtx.applicationContext, current)
            AerionAlarmStore.scheduleAlarmTrigger(reactCtx.applicationContext, parsed)
            promise.resolve(if (parsed.isEnabled) "aerion_med_alarm_${parsed.id}" else null)
        } catch (err: Exception) {
            promise.reject("AERION_ALARM_SCHED_ERR", err.message, err)
        }
    }

    @ReactMethod
    fun cancelAlarm(medicationId: String, promise: Promise) {
        try {
            val next = AerionAlarmStore.loadList(reactCtx.applicationContext)
                .filterNot { it.id == medicationId }
            AerionAlarmStore.saveList(reactCtx.applicationContext, next)
            AerionAlarmStore.cancelAlarmTrigger(reactCtx.applicationContext, medicationId)
            promise.resolve(true)
        } catch (err: Exception) {
            promise.reject("AERION_ALARM_CANCEL_ERR", err.message, err)
        }
    }

    @ReactMethod
    fun cancelAllAlarms(promise: Promise) {
        try {
            AerionAlarmStore.cancelAll(reactCtx.applicationContext)
            reactCtx.applicationContext.stopService(
                Intent(reactCtx.applicationContext, AerionAlarmSoundService::class.java)
            )
            promise.resolve(true)
        } catch (err: Exception) {
            promise.reject("AERION_ALARM_CANCEL_ALL_ERR", err.message, err)
        }
    }

    @ReactMethod
    fun stopRingingAlarm(promise: Promise) {
        try {
            reactCtx.applicationContext.stopService(
                Intent(reactCtx.applicationContext, AerionAlarmSoundService::class.java)
            )
            promise.resolve(true)
        } catch (err: Exception) {
            promise.reject("AERION_ALARM_STOP_ERR", err.message, err)
        }
    }

    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val am = reactCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                promise.resolve(am?.canScheduleExactAlarms() ?: false)
            } else {
                promise.resolve(true)
            }
        } catch (_: Exception) {
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun areNotificationsEnabled(promise: Promise) {
        try {
            val enabledBySystem = NotificationManagerCompat.from(reactCtx.applicationContext)
                .areNotificationsEnabled()
            val runtimeGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ContextCompat.checkSelfPermission(
                    reactCtx.applicationContext,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
            } else {
                true
            }
            promise.resolve(enabledBySystem && runtimeGranted)
        } catch (_: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun openPermissionSettings(target: String, promise: Promise) {
        try {
            val ctx = reactCtx.applicationContext
            val intent = if (target == "notification") {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
                    }
                } else {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.fromParts("package", ctx.packageName, null)
                    }
                }
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                        data = Uri.fromParts("package", ctx.packageName, null)
                    }
                } else {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.fromParts("package", ctx.packageName, null)
                    }
                }
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
            promise.resolve(true)
        } catch (err: Exception) {
            promise.reject("AERION_SETTINGS_ERR", err.message, err)
        }
    }

    @ReactMethod
    fun consumePendingActions(promise: Promise) {
        try {
            val raw = AerionAlarmStore.consumePendingActions(reactCtx.applicationContext)
            promise.resolve(raw)
        } catch (_: Exception) {
            promise.resolve("[]")
        }
    }

    @ReactMethod
    fun consumeAdherenceEvents(promise: Promise) {
        try {
            val raw = AerionAlarmStore.consumeAdherenceEvents(reactCtx.applicationContext)
            promise.resolve(raw)
        } catch (_: Exception) {
            promise.resolve("[]")
        }
    }

    @ReactMethod
    fun getThreeDayAlarmHistory(promise: Promise) {
        try {
            promise.resolve(AerionAlarmStore.getThreeDayHistory(reactCtx.applicationContext))
        } catch (_: Exception) {
            promise.resolve("[]")
        }
    }

    @ReactMethod
    fun isDeviceLocationEnabled(promise: Promise) {
        try {
            val lm = reactCtx.getSystemService(Context.LOCATION_SERVICE) as? android.location.LocationManager
            val enabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                lm?.isLocationEnabled == true
            } else {
                @Suppress("DEPRECATION")
                val mode = Settings.Secure.getInt(
                    reactCtx.contentResolver,
                    Settings.Secure.LOCATION_MODE,
                    Settings.Secure.LOCATION_MODE_OFF,
                )
                mode != Settings.Secure.LOCATION_MODE_OFF
            }
            promise.resolve(enabled)
        } catch (_: Exception) {
            promise.resolve(true)
        }
    }

    private fun parseItem(map: ReadableMap): StoredAlarmItem? {
        val id = if (map.hasKey("id")) map.getString("id")?.trim() else null
        if (id.isNullOrEmpty()) return null
        val name = if (map.hasKey("name")) map.getString("name") ?: "Medication" else "Medication"
        val dosageType =
            if (map.hasKey("dosageType")) map.getString("dosageType") ?: "Reminder" else "Reminder"
        val time = if (map.hasKey("time")) map.getString("time") ?: "08:00" else "08:00"
        val isEnabled = if (map.hasKey("isEnabled")) map.getBoolean("isEnabled") else true
        val reminderType = "alarm"
        val repeatModeRaw =
            if (map.hasKey("repeatMode")) map.getString("repeatMode") ?: "daily" else "daily"
        val repeatMode = when (repeatModeRaw) {
            "once", "weekly", "daily" -> repeatModeRaw
            else -> "daily"
        }

        val repeatDays = mutableListOf<Int>()
        if (map.hasKey("repeatDays") && !map.isNull("repeatDays")) {
            val arr = map.getArray("repeatDays")
            if (arr != null) {
                for (j in 0 until arr.size()) {
                    val d = arr.getInt(j)
                    if (d in 0..6) {
                        repeatDays.add(d)
                    }
                }
            }
        }

        return StoredAlarmItem(
            id = id,
            name = name,
            dosageType = dosageType,
            time = time,
            isEnabled = isEnabled,
            reminderType = reminderType,
            repeatMode = repeatMode,
            repeatDays = repeatDays.distinct(),
        )
    }
}

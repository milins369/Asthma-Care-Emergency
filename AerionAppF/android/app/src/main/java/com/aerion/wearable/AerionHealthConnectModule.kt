package com.aerion.wearable

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.Instant

/**
 * Native Google Health Connect bridge (Android 8.0+ / API 26+).
 * Reads Heart Rate & Blood Oxygen (SpO2) shared by compatible smartwatch/fitness-belt
 * companion apps (Samsung Health, Fitbit/Google Pixel Watch, Garmin Connect, Zepp/Amazfit,
 * OHealth/OnePlus, Mi Fitness/Xiaomi/Redmi, etc.) without Bluetooth scanning.
 */
class AerionHealthConnectModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    companion object {
        private const val REQ_HC_PERMS = 46022
        private const val HC_PACKAGE = "com.google.android.apps.healthdata"
    }

    private var pendingPermPromise: Promise? = null
    private val scope = CoroutineScope(Dispatchers.IO)

    private val requiredPermissions: Set<String>
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            setOf(
                HealthPermission.getReadPermission(HeartRateRecord::class),
                HealthPermission.getReadPermission(OxygenSaturationRecord::class),
            )
        } else {
            emptySet()
        }

    private val activityListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != REQ_HC_PERMS) return
            val promise = pendingPermPromise ?: return
            pendingPermPromise = null
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                promise.resolve(false)
                return
            }
            scope.launch {
                try {
                    val client = HealthConnectClient.getOrCreate(reactCtx)
                    val granted = client.permissionController.getGrantedPermissions()
                    promise.resolve(granted.containsAll(requiredPermissions))
                } catch (_: Exception) {
                    promise.resolve(false)
                }
            }
        }
    }

    init {
        reactCtx.addActivityEventListener(activityListener)
    }

    override fun getName(): String = "AerionHealthConnect"

    @ReactMethod
    fun getStatus(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            promise.resolve(
                Arguments.createMap().apply {
                    putString("sdkStatus", "unsupported")
                    putBoolean("installed", false)
                    putBoolean("hasPermissions", false)
                },
            )
            return
        }

        val status = HealthConnectClient.getSdkStatus(reactCtx, HC_PACKAGE)
        when (status) {
            HealthConnectClient.SDK_UNAVAILABLE -> {
                promise.resolve(
                    Arguments.createMap().apply {
                        putString("sdkStatus", "unavailable")
                        putBoolean("installed", false)
                        putBoolean("hasPermissions", false)
                    },
                )
            }
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> {
                promise.resolve(
                    Arguments.createMap().apply {
                        putString("sdkStatus", "not_installed")
                        putBoolean("installed", false)
                        putBoolean("hasPermissions", false)
                    },
                )
            }
            HealthConnectClient.SDK_AVAILABLE -> {
                scope.launch {
                    try {
                        val client = HealthConnectClient.getOrCreate(reactCtx)
                        val granted = client.permissionController.getGrantedPermissions()
                        val hasAll = granted.containsAll(requiredPermissions)
                        val hasAny = granted.any { it in requiredPermissions }
                        promise.resolve(
                            Arguments.createMap().apply {
                                putString("sdkStatus", "available")
                                putBoolean("installed", true)
                                putBoolean("hasPermissions", hasAll)
                                putBoolean("hasAnyPermission", hasAny)
                            },
                        )
                    } catch (exc: Exception) {
                        promise.resolve(
                            Arguments.createMap().apply {
                                putString("sdkStatus", "available")
                                putBoolean("installed", true)
                                putBoolean("hasPermissions", false)
                                putString("error", exc.message ?: "")
                            },
                        )
                    }
                }
            }
            else -> {
                promise.resolve(
                    Arguments.createMap().apply {
                        putString("sdkStatus", "unavailable")
                        putBoolean("installed", false)
                        putBoolean("hasPermissions", false)
                    },
                )
            }
        }
    }

    @ReactMethod
    fun requestPermissions(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            promise.resolve(false)
            return
        }
        val activity = currentActivity
        if (activity == null) {
            promise.resolve(false)
            return
        }
        val status = HealthConnectClient.getSdkStatus(reactCtx, HC_PACKAGE)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            promise.resolve(false)
            return
        }
        try {
            pendingPermPromise = promise
            val contract = PermissionController.createRequestPermissionResultContract()
            val intent = contract.createIntent(reactCtx, requiredPermissions)
            activity.startActivityForResult(intent, REQ_HC_PERMS)
        } catch (exc: Exception) {
            pendingPermPromise = null
            // Fall back to opening Health Connect settings directly
            try {
                val fallback = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactCtx.startActivity(fallback)
                promise.resolve(false)
            } catch (_: Exception) {
                promise.reject("HC_PERM_ERR", exc.message ?: "Unable to open Health Connect.", exc)
            }
        }
    }

    @ReactMethod
    fun openInstallHealthConnect(promise: Promise) {
        try {
            val marketIntent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("market://details?id=$HC_PACKAGE"),
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactCtx.startActivity(marketIntent)
            promise.resolve(true)
        } catch (_: Exception) {
            try {
                val webIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=$HC_PACKAGE"),
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactCtx.startActivity(webIntent)
                promise.resolve(true)
            } catch (err: Exception) {
                promise.resolve(false)
            }
        }
    }

    @ReactMethod
    fun openHealthConnectSettings(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            promise.resolve(false)
            return
        }
        try {
            val intent = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactCtx.startActivity(intent)
            promise.resolve(true)
        } catch (_: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun readVitals(hoursBack: Double, promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            promise.resolve(
                Arguments.createMap().apply {
                    putArray("heartRates", Arguments.createArray())
                    putArray("spo2Readings", Arguments.createArray())
                },
            )
            return
        }

        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(reactCtx)
                val safeHours = hoursBack.coerceIn(1.0, 168.0).toLong()
                val end = Instant.now()
                val start = end.minusSeconds(safeHours * 3600L)
                val range = TimeRangeFilter.between(start, end)

                val hrResp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = HeartRateRecord::class,
                        timeRangeFilter = range,
                    ),
                )
                val hrList = mutableListOf<Triple<Long, Double, String>>()
                for (record in hrResp.records) {
                    val pkg = record.metadata.dataOrigin.packageName
                    for (sample in record.samples) {
                        val bpm = sample.beatsPerMinute.toDouble()
                        if (bpm in 25.0..250.0) {
                            hrList.add(Triple(sample.time.toEpochMilli(), bpm, pkg))
                        }
                    }
                }
                hrList.sortBy { it.first }
                val hrArr = Arguments.createArray()
                for ((ts, bpm, pkg) in hrList.takeLast(120)) {
                    hrArr.pushMap(
                        Arguments.createMap().apply {
                            putDouble("timestamp", ts.toDouble())
                            putDouble("bpm", bpm)
                            putString("sourceApp", pkg)
                        },
                    )
                }

                val spo2Resp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = OxygenSaturationRecord::class,
                        timeRangeFilter = range,
                    ),
                )
                val spo2List = mutableListOf<Triple<Long, Double, String>>()
                for (record in spo2Resp.records) {
                    val pct = record.percentage.value
                    val pkg = record.metadata.dataOrigin.packageName
                    if (pct in 40.0..100.0) {
                        spo2List.add(Triple(record.time.toEpochMilli(), pct, pkg))
                    }
                }
                spo2List.sortBy { it.first }
                val spo2Arr = Arguments.createArray()
                for ((ts, pct, pkg) in spo2List.takeLast(60)) {
                    spo2Arr.pushMap(
                        Arguments.createMap().apply {
                            putDouble("timestamp", ts.toDouble())
                            putDouble("spo2", pct)
                            putString("sourceApp", pkg)
                        },
                    )
                }

                promise.resolve(
                    Arguments.createMap().apply {
                        putArray("heartRates", hrArr)
                        putArray("spo2Readings", spo2Arr)
                    },
                )
            } catch (exc: Exception) {
                promise.reject("HC_READ_ERR", exc.message ?: "Unable to read Health Connect vitals.", exc)
            }
        }
    }

    override fun invalidate() {
        reactCtx.removeActivityEventListener(activityListener)
        super.invalidate()
    }
}

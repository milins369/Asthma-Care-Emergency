package com.aerion.wearable

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import java.util.ArrayDeque
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.pow

/**
 * Universal Android BLE GATT wearable bridge for smartwatches and fitness belts
 * (Titan, Fastrack, Garmin, Amazfit, Samsung, Google Pixel Watch, Redmi, Realme,
 * OnePlus, Noise, boAt, Polar, Wahoo, Coospo, Coros, Fitbit, Xiaomi/Mi, generic BLE).
 * Apple Watch devices are explicitly excluded.
 *
 * Standard Bluetooth SIG Services:
 * - Heart Rate Service:        0x180D / Characteristic 0x2A37
 * - Pulse Oximeter Service:    0x1822 / Characteristics 0x2A5F (continuous), 0x2A5E (spot-check)
 * - Battery Service:           0x180F / Characteristic 0x2A19
 */
class AerionWearableModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    companion object {
        const val EVENT_DEVICE_FOUND = "AerionWearableDeviceFound"
        const val EVENT_READING = "AerionWearableReading"
        const val EVENT_STATUS = "AerionWearableStatus"

        private const val REQ_BLE_PERMS = 45019
        private const val APPLE_COMPANY_ID = 0x004C

        private val UUID_HR_SERVICE = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb")
        private val UUID_HR_MEASUREMENT = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb")

        private val UUID_PLX_SERVICE = UUID.fromString("00001822-0000-1000-8000-00805f9b34fb")
        private val UUID_PLX_CONTINUOUS = UUID.fromString("00002a5f-0000-1000-8000-00805f9b34fb")
        private val UUID_PLX_SPOT_CHECK = UUID.fromString("00002a5e-0000-1000-8000-00805f9b34fb")

        private val UUID_BATTERY_SERVICE = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb")
        private val UUID_BATTERY_LEVEL = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb")

        private val UUID_CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeScanner: BluetoothLeScanner? = null
    private var activeGatt: BluetoothGatt? = null
    private var isScanning = false
    private var connectedDeviceName: String = ""
    private var connectedDeviceId: String = ""
    private var hasHrStream = false
    private var hasSpo2Stream = false
    private var lastBattery: Int? = null
    private var manualDisconnect = false

    private val seenScanAddresses = HashSet<String>()
    private val gattOpQueue = ArrayDeque<() -> Unit>()
    private var gattOpInFlight = false

    override fun getName(): String = "AerionWearable"

    @ReactMethod
    fun addListener(_eventName: String) {}

    @ReactMethod
    fun removeListeners(_count: Int) {}

    private fun bluetoothAdapter(): BluetoothAdapter? {
        val manager = reactCtx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    private fun requiredPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT,
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION)
        }
    }

    private fun hasBlePermissions(): Boolean {
        return requiredPermissions().all {
            ContextCompat.checkSelfPermission(reactCtx, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun emitEvent(name: String, payload: com.facebook.react.bridge.WritableMap) {
        try {
            if (reactCtx.hasActiveReactInstance()) {
                reactCtx
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(name, payload)
            }
        } catch (_: Exception) {
        }
    }

    private fun emitStatus(state: String, message: String, deviceId: String = "", deviceName: String = "") {
        val map = Arguments.createMap().apply {
            putString("state", state)
            putString("message", message)
            putString("deviceId", deviceId)
            putString("deviceName", deviceName)
            putBoolean("hasHrStream", hasHrStream)
            putBoolean("hasSpo2Stream", hasSpo2Stream)
        }
        emitEvent(EVENT_STATUS, map)
    }

    private fun isAppleWatch(name: String, result: ScanResult? = null): Boolean {
        val lower = name.lowercase()
        if (lower.contains("apple watch") || lower.contains("iwatch") || lower.startsWith("watch series")) {
            return true
        }
        if (result != null) {
            val appleData = result.scanRecord?.getManufacturerSpecificData(APPLE_COMPANY_ID)
            if (appleData != null && lower.contains("watch")) {
                return true
            }
        }
        return false
    }

    private fun guessBrand(name: String): String {
        val lower = name.lowercase()
        return when {
            lower.contains("titan") -> "Titan"
            lower.contains("fastrack") || lower.contains("reflex") -> "Fastrack"
            lower.contains("garmin") || lower.contains("forerunner") || lower.contains("fenix") || lower.contains("venu") -> "Garmin"
            lower.contains("amazfit") || lower.contains("zepp") || lower.contains("gtr") || lower.contains("gts") || lower.contains("bip") -> "Amazfit"
            lower.contains("galaxy") || lower.contains("samsung") -> "Samsung"
            lower.contains("pixel watch") || lower.contains("google") -> "Google"
            lower.contains("redmi") || lower.contains("xiaomi") || lower.contains("mi band") || lower.contains("mi smart") -> "Redmi / Xiaomi"
            lower.contains("realme") -> "Realme"
            lower.contains("oneplus") -> "OnePlus"
            lower.contains("fitbit") -> "Fitbit"
            lower.contains("noise") || lower.contains("colorfit") -> "Noise"
            lower.contains("boat") || lower.contains("wave") || lower.contains("storm") -> "boAt"
            lower.contains("fire-boltt") || lower.contains("fireboltt") -> "Fire-Boltt"
            lower.contains("polar") -> "Polar"
            lower.contains("wahoo") || lower.contains("tickr") -> "Wahoo"
            lower.contains("coospo") -> "Coospo"
            lower.contains("coros") -> "Coros"
            lower.contains("huawei") -> "Huawei"
            lower.contains("honor") -> "Honor"
            else -> "BLE Wearable"
        }
    }

    private fun guessDeviceType(name: String): String {
        val lower = name.lowercase()
        return if (
            lower.contains("belt") ||
            lower.contains("strap") ||
            lower.contains("chest") ||
            lower.contains("polar h") ||
            lower.contains("tickr") ||
            lower.contains("hrm") ||
            lower.contains("band") ||
            lower.contains("coospo")
        ) {
            "belt"
        } else {
            "watch"
        }
    }

    @ReactMethod
    fun getBluetoothState(promise: Promise) {
        val adapter = bluetoothAdapter()
        val map = Arguments.createMap().apply {
            putBoolean("supported", adapter != null)
            putBoolean("enabled", adapter?.isEnabled == true)
            putBoolean("hasPermissions", hasBlePermissions())
            putBoolean("connected", activeGatt != null)
            putString("deviceId", connectedDeviceId)
            putString("deviceName", connectedDeviceName)
        }
        promise.resolve(map)
    }

    @ReactMethod
    fun requestPermissions(promise: Promise) {
        if (hasBlePermissions()) {
            promise.resolve(true)
            return
        }
        val activity = currentActivity
        if (activity !is PermissionAwareActivity) {
            promise.resolve(false)
            return
        }
        val perms = requiredPermissions()
        val settled = AtomicBoolean(false)
        activity.requestPermissions(
            perms,
            REQ_BLE_PERMS,
            PermissionListener { requestCode, _, grantResults ->
                if (requestCode != REQ_BLE_PERMS) return@PermissionListener false
                val ok = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
                if (settled.compareAndSet(false, true)) {
                    promise.resolve(ok)
                }
                true
            },
        )
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun getPairedDevices(promise: Promise) {
        try {
            val adapter = bluetoothAdapter()
            if (adapter == null || !hasBlePermissions()) {
                promise.resolve(Arguments.createArray())
                return
            }
            val arr = Arguments.createArray()
            val bonded = adapter.bondedDevices ?: emptySet()
            for (device in bonded) {
                val rawName = try {
                    device.name ?: ""
                } catch (_: Exception) {
                    ""
                }
                if (rawName.isBlank()) continue
                if (isAppleWatch(rawName)) continue
                arr.pushMap(
                    Arguments.createMap().apply {
                        putString("id", device.address)
                        putString("name", rawName)
                        putInt("rssi", -50)
                        putBoolean("paired", true)
                        putString("brand", guessBrand(rawName))
                        putString("deviceType", guessDeviceType(rawName))
                        putBoolean("supportsHr", false)
                        putBoolean("supportsSpo2", false)
                    }
                )
            }
            promise.resolve(arr)
        } catch (err: Exception) {
            promise.reject("BLE_PAIRED_ERR", err.message, err)
        }
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun startScan(timeoutMs: Int, promise: Promise) {
        val adapter = bluetoothAdapter()
        if (adapter == null) {
            promise.reject("BLE_UNSUPPORTED", "Bluetooth LE is not supported on this device.")
            return
        }
        if (!adapter.isEnabled) {
            promise.reject("BLE_OFF", "Please turn on Bluetooth to scan for your smartwatch or fitness belt.")
            return
        }
        if (!hasBlePermissions()) {
            promise.reject("BLE_PERM", "Bluetooth permission is required to find nearby wearables.")
            return
        }

        stopScanInternal()
        val scanner = adapter.bluetoothLeScanner
        if (scanner == null) {
            promise.reject("BLE_SCANNER", "Bluetooth scanner is unavailable right now.")
            return
        }
        activeScanner = scanner
        seenScanAddresses.clear()
        isScanning = true

        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        try {
            scanner.startScan(null, settings, scanCallback)
            emitStatus("scanning", "Scanning for nearby smartwatches & fitness belts...")
            val safeTimeout = timeoutMs.coerceIn(4000, 30000).toLong()
            mainHandler.removeCallbacks(stopScanRunnable)
            mainHandler.postDelayed(stopScanRunnable, safeTimeout)
            promise.resolve(true)
        } catch (err: Exception) {
            isScanning = false
            promise.reject("BLE_SCAN_ERR", err.message ?: "Could not start Bluetooth scan.", err)
        }
    }

    private val stopScanRunnable = Runnable {
        stopScanInternal()
        if (activeGatt == null) {
            emitStatus("scan_complete", "Scan finished. Tap your wearable to connect.")
        }
    }

    private val scanCallback = object : ScanCallback() {
        @SuppressLint("MissingPermission")
        override fun onScanResult(callbackType: Int, result: ScanResult?) {
            val res = result ?: return
            val device = res.device ?: return
            val address = device.address ?: return
            val rawName = res.scanRecord?.deviceName ?: try {
                device.name ?: ""
            } catch (_: Exception) {
                ""
            }
            val serviceUuids = res.scanRecord?.serviceUuids?.map { it.uuid } ?: emptyList()
            val hasHr = serviceUuids.contains(UUID_HR_SERVICE)
            val hasSpo2 = serviceUuids.contains(UUID_PLX_SERVICE)

            // Filter out completely unnamed non-sensor beacons to keep picker clean
            if (rawName.isBlank() && !hasHr && !hasSpo2) return
            val displayName = if (rawName.isNotBlank()) rawName else "Fitness Sensor (${address.takeLast(5)})"
            if (isAppleWatch(displayName, res)) return

            if (!seenScanAddresses.add(address)) return

            emitEvent(
                EVENT_DEVICE_FOUND,
                Arguments.createMap().apply {
                    putString("id", address)
                    putString("name", displayName)
                    putInt("rssi", res.rssi)
                    putBoolean("paired", device.bondState == BluetoothDevice.BOND_BONDED)
                    putString("brand", guessBrand(displayName))
                    putString("deviceType", guessDeviceType(displayName))
                    putBoolean("supportsHr", hasHr)
                    putBoolean("supportsSpo2", hasSpo2)
                },
            )
        }

        override fun onScanFailed(errorCode: Int) {
            isScanning = false
            emitStatus("error", "Bluetooth scan failed (code $errorCode). Ensure Bluetooth is enabled.")
        }
    }

    @SuppressLint("MissingPermission")
    private fun stopScanInternal() {
        mainHandler.removeCallbacks(stopScanRunnable)
        if (isScanning) {
            try {
                activeScanner?.stopScan(scanCallback)
            } catch (_: Exception) {
            }
            isScanning = false
        }
    }

    @ReactMethod
    fun stopScan(promise: Promise) {
        stopScanInternal()
        promise.resolve(true)
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun connectDevice(deviceId: String, deviceName: String, promise: Promise) {
        val adapter = bluetoothAdapter()
        if (adapter == null || !adapter.isEnabled) {
            promise.reject("BLE_OFF", "Please turn on Bluetooth first.")
            return
        }
        if (!hasBlePermissions()) {
            promise.reject("BLE_PERM", "Bluetooth permission is required.")
            return
        }
        stopScanInternal()
        disconnectInternal(manual = true)
        manualDisconnect = false

        try {
            val device = adapter.getRemoteDevice(deviceId)
            val safeName = deviceName.ifBlank {
                try {
                    device.name ?: "Wearable"
                } catch (_: Exception) {
                    "Wearable"
                }
            }
            if (isAppleWatch(safeName)) {
                promise.reject("APPLE_EXCLUDED", "Apple Watch is excluded. Select an Android/BLE smartwatch or fitness belt.")
                return
            }
            connectedDeviceId = deviceId
            connectedDeviceName = safeName
            hasHrStream = false
            hasSpo2Stream = false
            lastBattery = null
            gattOpQueue.clear()
            gattOpInFlight = false

            emitStatus("connecting", "Connecting to $safeName...", deviceId, safeName)
            activeGatt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                device.connectGatt(reactCtx, true, gattCallback, BluetoothDevice.TRANSPORT_LE)
            } else {
                device.connectGatt(reactCtx, true, gattCallback)
            }
            promise.resolve(true)
        } catch (err: Exception) {
            promise.reject("BLE_CONNECT_ERR", err.message ?: "Could not connect to wearable.", err)
        }
    }

    @SuppressLint("MissingPermission")
    private fun disconnectInternal(manual: Boolean) {
        manualDisconnect = manual
        gattOpQueue.clear()
        gattOpInFlight = false
        val gatt = activeGatt
        activeGatt = null
        if (gatt != null) {
            try {
                gatt.disconnect()
            } catch (_: Exception) {
            }
            try {
                gatt.close()
            } catch (_: Exception) {
            }
        }
        hasHrStream = false
        hasSpo2Stream = false
        if (manual) {
            connectedDeviceId = ""
            connectedDeviceName = ""
            lastBattery = null
        }
    }

    @ReactMethod
    fun disconnect(promise: Promise) {
        disconnectInternal(manual = true)
        emitStatus("disconnected", "Wearable disconnected.")
        promise.resolve(true)
    }

    private fun enqueueGattOp(op: () -> Unit) {
        mainHandler.post {
            gattOpQueue.addLast(op)
            drainGattQueue()
        }
    }

    private fun drainGattQueue() {
        if (gattOpInFlight) return
        val next = gattOpQueue.pollFirst() ?: return
        gattOpInFlight = true
        try {
            next()
        } catch (_: Exception) {
            gattOpInFlight = false
            drainGattQueue()
        }
    }

    private fun finishGattOp() {
        mainHandler.post {
            gattOpInFlight = false
            drainGattQueue()
        }
    }

    @SuppressLint("MissingPermission")
    private fun enableNotifications(gatt: BluetoothGatt, ch: BluetoothGattCharacteristic, useIndicate: Boolean = false) {
        enqueueGattOp {
            val ok = gatt.setCharacteristicNotification(ch, true)
            val cccd = ch.getDescriptor(UUID_CCCD)
            if (!ok || cccd == null) {
                finishGattOp()
                return@enqueueGattOp
            }
            val value = if (useIndicate) {
                BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
            } else {
                BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val res = gatt.writeDescriptor(cccd, value)
                if (res != BluetoothGatt.GATT_SUCCESS) {
                    finishGattOp()
                }
            } else {
                @Suppress("DEPRECATION")
                cccd.value = value
                @Suppress("DEPRECATION")
                if (!gatt.writeDescriptor(cccd)) {
                    finishGattOp()
                }
            }
        }
    }

    private val gattCallback = object : BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                emitStatus(
                    "connected",
                    "Connected to $connectedDeviceName. Discovering vitals sensors...",
                    connectedDeviceId,
                    connectedDeviceName,
                )
                mainHandler.postDelayed({
                    try {
                        gatt.discoverServices()
                    } catch (_: Exception) {
                    }
                }, 250)
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                if (manualDisconnect) {
                    emitStatus("disconnected", "Wearable disconnected.")
                } else {
                    emitStatus(
                        "reconnecting",
                        "Connection interrupted. Waiting for $connectedDeviceName to report...",
                        connectedDeviceId,
                        connectedDeviceName,
                    )
                }
            }
        }

        @SuppressLint("MissingPermission")
        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                emitStatus("connected_no_gatt", "Connected, but could not discover GATT vitals services.", connectedDeviceId, connectedDeviceName)
                return
            }

            hasHrStream = false
            hasSpo2Stream = false

            val hrCh = gatt.getService(UUID_HR_SERVICE)?.getCharacteristic(UUID_HR_MEASUREMENT)
            if (hrCh != null) {
                hasHrStream = true
                enableNotifications(gatt, hrCh, useIndicate = false)
            }

            val plxSvc = gatt.getService(UUID_PLX_SERVICE)
            val plxCont = plxSvc?.getCharacteristic(UUID_PLX_CONTINUOUS)
            val plxSpot = plxSvc?.getCharacteristic(UUID_PLX_SPOT_CHECK)
            if (plxCont != null) {
                hasSpo2Stream = true
                enableNotifications(gatt, plxCont, useIndicate = false)
            }
            if (plxSpot != null) {
                hasSpo2Stream = true
                enableNotifications(gatt, plxSpot, useIndicate = true)
            }

            val battCh = gatt.getService(UUID_BATTERY_SERVICE)?.getCharacteristic(UUID_BATTERY_LEVEL)
            if (battCh != null) {
                enqueueGattOp {
                    if (!gatt.readCharacteristic(battCh)) {
                        finishGattOp()
                    }
                }
            }

            val msg = when {
                hasHrStream && hasSpo2Stream ->
                    "Streaming live Heart Rate & SpO₂ from $connectedDeviceName"
                hasHrStream ->
                    "Streaming live Heart Rate from $connectedDeviceName (SpO₂ GATT not exposed by watch)"
                hasSpo2Stream ->
                    "Streaming live SpO₂ from $connectedDeviceName (HR GATT not exposed by watch)"
                else ->
                    "Connected to $connectedDeviceName, but standard BLE HR/SpO₂ GATT is locked by this brand. Enable HR broadcast on the watch or use manual sync below."
            }
            emitStatus(
                if (hasHrStream || hasSpo2Stream) "streaming" else "connected_no_gatt",
                msg,
                connectedDeviceId,
                connectedDeviceName,
            )
        }

        override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            finishGattOp()
        }

        @Deprecated("Deprecated in API 33")
        override fun onCharacteristicRead(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int,
        ) {
            if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == UUID_BATTERY_LEVEL) {
                @Suppress("DEPRECATION")
                val data = characteristic.value
                if (data != null && data.isNotEmpty()) {
                    lastBattery = data[0].toInt() and 0xFF
                }
            }
            finishGattOp()
        }

        override fun onCharacteristicRead(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
            status: Int,
        ) {
            if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == UUID_BATTERY_LEVEL && value.isNotEmpty()) {
                lastBattery = value[0].toInt() and 0xFF
            }
            finishGattOp()
        }

        @Deprecated("Deprecated in API 33")
        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
        ) {
            @Suppress("DEPRECATION")
            val data = characteristic.value ?: return
            handleSensorPacket(characteristic.uuid, data)
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
        ) {
            handleSensorPacket(characteristic.uuid, value)
        }
    }

    private fun handleSensorPacket(uuid: UUID, bytes: ByteArray) {
        if (bytes.isEmpty()) return
        val nowMs = System.currentTimeMillis()
        when (uuid) {
            UUID_HR_MEASUREMENT -> {
                val bpm = parseHeartRateBpm(bytes) ?: return
                if (bpm in 25..250) {
                    emitEvent(
                        EVENT_READING,
                        Arguments.createMap().apply {
                            putDouble("bpm", bpm.toDouble())
                            putDouble("timestamp", nowMs.toDouble())
                            putString("deviceId", connectedDeviceId)
                            putString("deviceName", connectedDeviceName)
                            putString("brand", guessBrand(connectedDeviceName))
                            lastBattery?.let { putInt("battery", it) }
                        },
                    )
                }
            }
            UUID_PLX_CONTINUOUS, UUID_PLX_SPOT_CHECK -> {
                val (spo2, pulse) = parsePulseOx(bytes, isContinuous = uuid == UUID_PLX_CONTINUOUS)
                val map = Arguments.createMap().apply {
                    putDouble("timestamp", nowMs.toDouble())
                    putString("deviceId", connectedDeviceId)
                    putString("deviceName", connectedDeviceName)
                    putString("brand", guessBrand(connectedDeviceName))
                    lastBattery?.let { putInt("battery", it) }
                }
                var hasAny = false
                if (spo2 != null && spo2 in 40.0..100.0) {
                    map.putDouble("spo2", spo2)
                    hasAny = true
                }
                if (pulse != null && pulse in 25.0..250.0) {
                    map.putDouble("bpm", pulse)
                    hasAny = true
                }
                if (hasAny) {
                    emitEvent(EVENT_READING, map)
                }
            }
        }
    }

    private fun parseHeartRateBpm(bytes: ByteArray): Int? {
        if (bytes.size < 2) return null
        val flags = bytes[0].toInt() and 0xFF
        val isUint16 = (flags and 0x01) != 0
        return if (isUint16) {
            if (bytes.size < 3) null
            else (bytes[1].toInt() and 0xFF) or ((bytes[2].toInt() and 0xFF) shl 8)
        } else {
            bytes[1].toInt() and 0xFF
        }
    }

    private fun parseSfloat(lsb: Int, msb: Int): Double? {
        val raw = (lsb and 0xFF) or ((msb and 0xFF) shl 8)
        var mantissa = raw and 0x0FFF
        if (mantissa >= 0x0800) mantissa -= 0x1000
        if (mantissa == 0x07FF || mantissa == -0x0800 || mantissa == 0x07FE || mantissa == -0x07FE) {
            return null
        }
        var exp = (raw shr 12) and 0x0F
        if (exp >= 0x08) exp -= 0x10
        return mantissa * 10.0.pow(exp.toDouble())
    }

    private fun parsePulseOx(bytes: ByteArray, isContinuous: Boolean): Pair<Double?, Double?> {
        val minSize = if (isContinuous) 5 else 12
        if (bytes.size < 5) return null to null
        val spo2 = parseSfloat(bytes[1].toInt(), bytes[2].toInt())
        val pulse = parseSfloat(bytes[3].toInt(), bytes[4].toInt())
        if (!isContinuous && bytes.size < minSize) {
            return spo2 to pulse
        }
        return spo2 to pulse
    }

    override fun invalidate() {
        stopScanInternal()
        disconnectInternal(manual = true)
        super.invalidate()
    }
}

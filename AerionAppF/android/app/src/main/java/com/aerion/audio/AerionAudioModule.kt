package com.aerion.audio

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

class AerionAudioModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    companion object {
        const val EVENT_AUDIO_LEVEL = "AerionAudioLevel"
        private const val SAMPLE_RATE = 16000
        private const val REQ_RECORD_AUDIO = 44012
    }

    private val isRecordingFlag = AtomicBoolean(false)
    private val cancelRecordingFlag = AtomicBoolean(false)
    private val stopRecordingFlag = AtomicBoolean(false)
    private val isMutedFlag = AtomicBoolean(false)

    private var recordThread: Thread? = null
    private var mediaPlayer: MediaPlayer? = null
    private var playbackCancelCallback: (() -> Unit)? = null
    private val playbackLock = Any()

    override fun getName(): String = "AerionAudio"

    @ReactMethod
    fun addListener(_eventName: String) {
        // Required for NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(_count: Int) {
        // Required for NativeEventEmitter
    }

    private fun emitLevel(rms: Double, speechDetected: Boolean) {
        try {
            if (reactCtx.hasActiveReactInstance()) {
                val map = Arguments.createMap().apply {
                    putDouble("rms", rms)
                    putBoolean("speechDetected", speechDetected)
                }
                reactCtx
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(EVENT_AUDIO_LEVEL, map)
            }
        } catch (_: Exception) {
        }
    }

    @ReactMethod
    fun hasMicrophonePermission(promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactCtx,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED
        promise.resolve(granted)
    }

    @ReactMethod
    fun requestMicrophonePermission(promise: Promise) {
        val alreadyGranted = ContextCompat.checkSelfPermission(
            reactCtx,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED
        if (alreadyGranted) {
            promise.resolve(true)
            return
        }

        val activity = currentActivity
        if (activity !is PermissionAwareActivity) {
            promise.resolve(false)
            return
        }

        val settled = AtomicBoolean(false)
        activity.requestPermissions(
            arrayOf(Manifest.permission.RECORD_AUDIO),
            REQ_RECORD_AUDIO,
            PermissionListener { requestCode, permissions, grantResults ->
                if (requestCode != REQ_RECORD_AUDIO) {
                    return@PermissionListener false
                }
                val granted = permissions.indices.any { idx ->
                    permissions[idx] == Manifest.permission.RECORD_AUDIO &&
                        grantResults.getOrNull(idx) == PackageManager.PERMISSION_GRANTED
                }
                if (settled.compareAndSet(false, true)) {
                    promise.resolve(granted)
                }
                true
            },
        )
    }

    @ReactMethod
    fun setSpeakerOn(enabled: Boolean, promise: Promise) {
        try {
            val audioManager = reactCtx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            if (enabled) {
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val speaker = audioManager.availableCommunicationDevices
                        .firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                    if (speaker != null) {
                        audioManager.setCommunicationDevice(speaker)
                    } else {
                        @Suppress("DEPRECATION")
                        audioManager.isSpeakerphoneOn = true
                    }
                } else {
                    @Suppress("DEPRECATION")
                    audioManager.isSpeakerphoneOn = true
                }
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    audioManager.clearCommunicationDevice()
                }
                @Suppress("DEPRECATION")
                audioManager.isSpeakerphoneOn = false
                audioManager.mode = AudioManager.MODE_NORMAL
            }
            promise.resolve(true)
        } catch (exc: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun setMuted(muted: Boolean, promise: Promise) {
        isMutedFlag.set(muted)
        promise.resolve(true)
    }

    @ReactMethod
    fun startRecording(
        maxSeconds: Int,
        silenceThreshold: Double,
        silenceDurationSeconds: Double,
        promise: Promise,
    ) {
        val granted = ContextCompat.checkSelfPermission(
            reactCtx,
            Manifest.permission.RECORD_AUDIO,
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
            promise.reject("MIC_PERMISSION", "Microphone permission is required.")
            return
        }

        if (!isRecordingFlag.compareAndSet(false, true)) {
            promise.reject("ALREADY_RECORDING", "Recording is already active.")
            return
        }

        cancelRecordingFlag.set(false)
        stopRecordingFlag.set(false)

        val safeMaxMs = (maxSeconds.coerceIn(3, 90)) * 1000L
        val safeSilenceMs = (silenceDurationSeconds.coerceIn(0.8, 10.0) * 1000.0).toLong()
        val outFile = File(reactCtx.cacheDir, "aerion_voice_turn_${System.currentTimeMillis()}.wav")

        val thread = Thread {
            var recorder: AudioRecord? = null
            var fos: FileOutputStream? = null
            val startMs = System.currentTimeMillis()
            var totalDataBytes = 0L

            try {
                val minBuf = AudioRecord.getMinBufferSize(
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                )
                val chunkSamples = (SAMPLE_RATE * 0.1).toInt()
                val chunkBytes = chunkSamples * 2
                val bufferSize = maxOf(minBuf, chunkBytes * 4)

                recorder = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufferSize,
                )

                if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                    recorder.release()
                    recorder = AudioRecord(
                        MediaRecorder.AudioSource.MIC,
                        SAMPLE_RATE,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        bufferSize,
                    )
                }

                if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                    throw IllegalStateException("Microphone could not be initialized.")
                }

                fos = FileOutputStream(outFile)
                // Reserve 44 bytes for RIFF/WAVE header
                fos.write(ByteArray(44))

                recorder.startRecording()
                val shortBuf = ShortArray(chunkSamples)
                val byteBuf = ByteArray(chunkBytes)
                var speechStarted = false
                var silenceElapsedMs = 0L
                var lastReadMs = System.currentTimeMillis()

                while (!cancelRecordingFlag.get() && !stopRecordingFlag.get()) {
                    val readCount = recorder.read(shortBuf, 0, chunkSamples)
                    val nowMs = System.currentTimeMillis()
                    val dtMs = (nowMs - lastReadMs).coerceAtLeast(10L)
                    lastReadMs = nowMs

                    if (readCount > 0) {
                        val muted = isMutedFlag.get()
                        var sumSq = 0.0
                        for (i in 0 until readCount) {
                            val sample = if (muted) 0 else shortBuf[i].toInt()
                            val norm = sample / 32768.0
                            sumSq += norm * norm
                            byteBuf[i * 2] = (sample and 0xFF).toByte()
                            byteBuf[i * 2 + 1] = ((sample shr 8) and 0xFF).toByte()
                        }
                        val rms = sqrt(sumSq / readCount)
                        fos.write(byteBuf, 0, readCount * 2)
                        totalDataBytes += (readCount * 2)

                        if (!muted && rms > silenceThreshold) {
                            speechStarted = true
                            silenceElapsedMs = 0L
                        } else if (speechStarted) {
                            silenceElapsedMs += dtMs
                        }

                        emitLevel(rms, speechStarted)

                        val elapsedMs = nowMs - startMs
                        if ((speechStarted && silenceElapsedMs >= safeSilenceMs) || elapsedMs >= safeMaxMs) {
                            break
                        }
                    } else if (nowMs - startMs >= safeMaxMs) {
                        break
                    }
                }

                fos.flush()
                fos.close()
                fos = null

                if (cancelRecordingFlag.get()) {
                    outFile.delete()
                    val res = Arguments.createMap().apply {
                        putString("wavPath", "")
                        putInt("durationMs", (System.currentTimeMillis() - startMs).toInt())
                        putBoolean("cancelled", true)
                    }
                    promise.resolve(res)
                    return@Thread
                }

                writeWavHeader(outFile, totalDataBytes, SAMPLE_RATE, 1, 16)
                val res = Arguments.createMap().apply {
                    putString("wavPath", outFile.absolutePath)
                    putInt("durationMs", (System.currentTimeMillis() - startMs).toInt())
                    putBoolean("cancelled", false)
                }
                promise.resolve(res)
            } catch (exc: Exception) {
                try {
                    fos?.close()
                } catch (_: Exception) {
                }
                outFile.delete()
                promise.reject("RECORD_ERROR", exc.message ?: "Recording failed.", exc)
            } finally {
                try {
                    if (recorder != null) {
                        if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                            recorder.stop()
                        }
                        recorder.release()
                    }
                } catch (_: Exception) {
                }
                try {
                    fos?.close()
                } catch (_: Exception) {
                }
                emitLevel(0.0, false)
                isRecordingFlag.set(false)
            }
        }
        recordThread = thread
        thread.start()
    }

    @ReactMethod
    fun stopRecording(promise: Promise) {
        stopRecordingFlag.set(true)
        promise.resolve(true)
    }

    @ReactMethod
    fun cancelRecording(promise: Promise) {
        cancelRecordingFlag.set(true)
        stopRecordingFlag.set(true)
        promise.resolve(true)
    }

    private fun stopPlaybackInternal() {
        val cb: (() -> Unit)?
        synchronized(playbackLock) {
            cb = playbackCancelCallback
            playbackCancelCallback = null
            try {
                mediaPlayer?.let { mp ->
                    if (mp.isPlaying) {
                        mp.stop()
                    }
                    mp.reset()
                    mp.release()
                }
            } catch (_: Exception) {
            }
            mediaPlayer = null
        }
        cb?.invoke()
    }

    @ReactMethod
    fun playAudioBase64(base64Wav: String, promise: Promise) {
        if (base64Wav.isBlank()) {
            promise.resolve(true)
            return
        }

        stopPlaybackInternal()

        val tempFile = File(reactCtx.cacheDir, "aerion_tts_${System.currentTimeMillis()}.wav")
        val settled = AtomicBoolean(false)

        fun finish(completed: Boolean) {
            tempFile.delete()
            if (settled.compareAndSet(false, true)) {
                promise.resolve(completed)
            }
        }

        try {
            val bytes = Base64.decode(base64Wav, Base64.DEFAULT)
            FileOutputStream(tempFile).use { it.write(bytes) }

            val mp = MediaPlayer()
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build(),
            )
            mp.setDataSource(tempFile.absolutePath)
            mp.setOnCompletionListener {
                synchronized(playbackLock) {
                    playbackCancelCallback = null
                    try {
                        it.release()
                    } catch (_: Exception) {
                    }
                    if (mediaPlayer === it) {
                        mediaPlayer = null
                    }
                }
                finish(true)
            }
            mp.setOnErrorListener { player, _, _ ->
                synchronized(playbackLock) {
                    playbackCancelCallback = null
                    try {
                        player.release()
                    } catch (_: Exception) {
                    }
                    if (mediaPlayer === player) {
                        mediaPlayer = null
                    }
                }
                finish(false)
                true
            }

            synchronized(playbackLock) {
                mediaPlayer = mp
                playbackCancelCallback = { finish(false) }
            }

            mp.prepare()
            mp.start()
        } catch (exc: Exception) {
            stopPlaybackInternal()
            tempFile.delete()
            if (settled.compareAndSet(false, true)) {
                promise.reject("PLAY_ERROR", exc.message ?: "Audio playback failed.", exc)
            }
        }
    }

    @ReactMethod
    fun playRawAudio(rawName: String, promise: Promise) {
        val cleanName = rawName.trim().lowercase()
        if (cleanName.isBlank()) {
            promise.resolve(false)
            return
        }

        val resId = reactCtx.resources.getIdentifier(cleanName, "raw", reactCtx.packageName)
        if (resId == 0) {
            promise.reject("RAW_NOT_FOUND", "Bundled audio resource not found: $cleanName")
            return
        }

        stopPlaybackInternal()
        val settled = AtomicBoolean(false)

        fun finish(completed: Boolean) {
            if (settled.compareAndSet(false, true)) {
                promise.resolve(completed)
            }
        }

        try {
            val afd = reactCtx.resources.openRawResourceFd(resId)
            val mp = MediaPlayer()
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build(),
            )
            afd.use {
                mp.setDataSource(it.fileDescriptor, it.startOffset, it.length)
            }
            mp.setOnCompletionListener {
                synchronized(playbackLock) {
                    playbackCancelCallback = null
                    try {
                        it.release()
                    } catch (_: Exception) {
                    }
                    if (mediaPlayer === it) {
                        mediaPlayer = null
                    }
                }
                finish(true)
            }
            mp.setOnErrorListener { player, _, _ ->
                synchronized(playbackLock) {
                    playbackCancelCallback = null
                    try {
                        player.release()
                    } catch (_: Exception) {
                    }
                    if (mediaPlayer === player) {
                        mediaPlayer = null
                    }
                }
                finish(false)
                true
            }

            synchronized(playbackLock) {
                mediaPlayer = mp
                playbackCancelCallback = { finish(false) }
            }

            mp.prepare()
            mp.start()
        } catch (exc: Exception) {
            stopPlaybackInternal()
            if (settled.compareAndSet(false, true)) {
                promise.reject("PLAY_RAW_ERROR", exc.message ?: "Audio playback failed.", exc)
            }
        }
    }

    @ReactMethod
    fun stopPlayback(promise: Promise) {
        stopPlaybackInternal()
        promise.resolve(true)
    }

    @ReactMethod
    fun deleteTempFile(path: String, promise: Promise) {
        try {
            val clean = path.removePrefix("file://")
            if (clean.isNotBlank()) {
                val f = File(clean)
                if (f.exists() && f.canonicalPath.startsWith(reactCtx.cacheDir.canonicalPath)) {
                    f.delete()
                }
            }
        } catch (_: Exception) {
        }
        promise.resolve(true)
    }

    override fun invalidate() {
        cancelRecordingFlag.set(true)
        stopRecordingFlag.set(true)
        stopPlaybackInternal()
        try {
            val audioManager = reactCtx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                audioManager.clearCommunicationDevice()
            }
            @Suppress("DEPRECATION")
            audioManager.isSpeakerphoneOn = false
            audioManager.mode = AudioManager.MODE_NORMAL
        } catch (_: Exception) {
        }
        super.invalidate()
    }

    private fun writeWavHeader(
        file: File,
        totalAudioLen: Long,
        sampleRate: Int,
        channels: Int,
        bitsPerSample: Int,
    ) {
        val totalDataLen = totalAudioLen + 36
        val byteRate = sampleRate * channels * bitsPerSample / 8
        val blockAlign = channels * bitsPerSample / 8
        val header = ByteArray(44)

        header[0] = 'R'.code.toByte()
        header[1] = 'I'.code.toByte()
        header[2] = 'F'.code.toByte()
        header[3] = 'F'.code.toByte()
        header[4] = (totalDataLen and 0xff).toByte()
        header[5] = ((totalDataLen shr 8) and 0xff).toByte()
        header[6] = ((totalDataLen shr 16) and 0xff).toByte()
        header[7] = ((totalDataLen shr 24) and 0xff).toByte()
        header[8] = 'W'.code.toByte()
        header[9] = 'A'.code.toByte()
        header[10] = 'V'.code.toByte()
        header[11] = 'E'.code.toByte()
        header[12] = 'f'.code.toByte()
        header[13] = 'm'.code.toByte()
        header[14] = 't'.code.toByte()
        header[15] = ' '.code.toByte()
        header[16] = 16
        header[17] = 0
        header[18] = 0
        header[19] = 0
        header[20] = 1
        header[21] = 0
        header[22] = channels.toByte()
        header[23] = 0
        header[24] = (sampleRate and 0xff).toByte()
        header[25] = ((sampleRate shr 8) and 0xff).toByte()
        header[26] = ((sampleRate shr 16) and 0xff).toByte()
        header[27] = ((sampleRate shr 24) and 0xff).toByte()
        header[28] = (byteRate and 0xff).toByte()
        header[29] = ((byteRate shr 8) and 0xff).toByte()
        header[30] = ((byteRate shr 16) and 0xff).toByte()
        header[31] = ((byteRate shr 24) and 0xff).toByte()
        header[32] = blockAlign.toByte()
        header[33] = 0
        header[34] = bitsPerSample.toByte()
        header[35] = 0
        header[36] = 'd'.code.toByte()
        header[37] = 'a'.code.toByte()
        header[38] = 't'.code.toByte()
        header[39] = 'a'.code.toByte()
        header[40] = (totalAudioLen and 0xff).toByte()
        header[41] = ((totalAudioLen shr 8) and 0xff).toByte()
        header[42] = ((totalAudioLen shr 16) and 0xff).toByte()
        header[43] = ((totalAudioLen shr 24) and 0xff).toByte()

        RandomAccessFile(file, "rw").use { raf ->
            raf.seek(0)
            raf.write(header)
        }
    }
}

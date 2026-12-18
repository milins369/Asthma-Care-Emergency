package com.aerion.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.Ringtone
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.StyleSpan
import android.widget.RemoteViews
import com.aerion.R
import kotlin.math.abs
import kotlin.math.max

class AerionAlarmSoundService : Service() {
    companion object {
        const val CHANNEL_ID = "aerion_alarm_ring_channel_v1"
        const val CHANNEL_ID_REMINDER = "aerion_med_reminder_notify_v1"
        const val NOTIFICATION_ID = 41001

        const val ACTION_START = "com.aerion.alarm.ACTION_START"
        const val ACTION_DISMISS = "com.aerion.alarm.ACTION_DISMISS"
        const val ACTION_SNOOZE = "com.aerion.alarm.ACTION_SNOOZE"
        const val ACTION_ALARM_FINISHED = "com.aerion.alarm.ACTION_ALARM_FINISHED"

        const val EXTRA_ALARM_ID = "extra_alarm_id"
        const val EXTRA_MED_NAME = "extra_med_name"
        const val EXTRA_DOSAGE_TYPE = "extra_dosage_type"
        const val EXTRA_TIME = "extra_time"
        const val EXTRA_REMINDER_TYPE = "extra_reminder_type"
        const val EXTRA_REPEAT_MODE = "extra_repeat_mode"
        const val EXTRA_IS_SNOOZE = "extra_is_snooze"
        const val EXTRA_SNOOZE_MINUTES = "extra_snooze_minutes"
        const val EXTRA_NOTIFICATION_ID = "extra_notification_id"

        fun reminderNotificationId(alarmId: String): Int {
            return NOTIFICATION_ID + 100 + (abs(alarmId.hashCode()) % 50_000)
        }

        private fun buildBoldBodySpan(medName: String): SpannableStringBuilder {
            val safeName = medName.trim().ifEmpty { "Medication" }
            val ssb = SpannableStringBuilder(safeName)
            ssb.setSpan(
                StyleSpan(Typeface.BOLD),
                0,
                safeName.length,
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
            ssb.append(" \u2014 Take your scheduled dose now.")
            return ssb
        }

        private fun buildAerionStyledRemoteViews(
            context: Context,
            medName: String,
        ): Pair<RemoteViews, RemoteViews> {
            val bodySpan = buildBoldBodySpan(medName)
            val compact = RemoteViews(context.packageName, R.layout.aerion_reminder_notification).apply {
                setTextViewText(R.id.aerion_notif_title, "Aerion \u2022 Medication Time")
                setTextViewText(R.id.aerion_notif_body, bodySpan)
            }
            val expanded = RemoteViews(context.packageName, R.layout.aerion_reminder_notification_big).apply {
                setTextViewText(R.id.aerion_notif_title_big, "Aerion \u2022 Medication Time")
                setTextViewText(R.id.aerion_notif_body_big, bodySpan)
            }
            return compact to expanded
        }

        /**
         * Posts the Air-Blue AQI-themed notification reminder (`reminderType == "notification"`),
         * working reliably whether the app is open, backgrounded, or closed.
         */
        fun postReminderNotification(
            context: Context,
            alarmId: String,
            medName: String,
            dosageType: String,
            time: String,
        ) {
            val manager =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                    ?: return
            ensureReminderNotificationChannel(manager)

            val notifId = reminderNotificationId(alarmId)
            val activityIntent = Intent(context, AerionAlarmActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_ALARM_ID, alarmId)
                putExtra(EXTRA_MED_NAME, medName)
                putExtra(EXTRA_DOSAGE_TYPE, dosageType)
                putExtra(EXTRA_TIME, time)
                putExtra(EXTRA_NOTIFICATION_ID, notifId)
            }
            val tapPending = PendingIntent.getActivity(
                context,
                notifId + 1,
                activityIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val markTakenIntent = Intent(context, AerionAlarmReceiver::class.java).apply {
                action = AerionAlarmReceiver.ACTION_NOTIFICATION_MARK_TAKEN
                putExtra(EXTRA_ALARM_ID, alarmId)
                putExtra(EXTRA_NOTIFICATION_ID, notifId)
            }
            val markTakenPending = PendingIntent.getBroadcast(
                context,
                notifId + 2,
                markTakenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val snoozeIntent = Intent(context, AerionAlarmReceiver::class.java).apply {
                action = AerionAlarmReceiver.ACTION_NOTIFICATION_SNOOZE
                putExtra(EXTRA_ALARM_ID, alarmId)
                putExtra(EXTRA_MED_NAME, medName)
                putExtra(EXTRA_DOSAGE_TYPE, dosageType)
                putExtra(EXTRA_NOTIFICATION_ID, notifId)
            }
            val snoozePending = PendingIntent.getBroadcast(
                context,
                notifId + 3,
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val (compactView, expandedView) = buildAerionStyledRemoteViews(context, medName)
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(context, CHANNEL_ID_REMINDER)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH)
            }

            builder
                .setSmallIcon(R.mipmap.ic_launcher)
                .setColor(Color.parseColor("#A8CFF0"))
                .setContentTitle("Aerion \u2022 Medication Time")
                .setContentText(buildBoldBodySpan(medName))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(tapPending)
                .setAutoCancel(false)
                .addAction(
                    Notification.Action.Builder(
                        Icon.createWithResource(context, R.mipmap.ic_launcher),
                        "Mark Taken",
                        markTakenPending,
                    ).build(),
                )
                .addAction(
                    Notification.Action.Builder(
                        Icon.createWithResource(context, R.mipmap.ic_launcher),
                        "Snooze 5 min",
                        snoozePending,
                    ).build(),
                )

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setCustomContentView(compactView)
                builder.setCustomBigContentView(expandedView)
                builder.setStyle(Notification.DecoratedCustomViewStyle())
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder.setColorized(true)
            }

            manager.notify(notifId, builder.build())
        }

        private fun ensureReminderNotificationChannel(manager: NotificationManager) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            if (manager.getNotificationChannel(CHANNEL_ID_REMINDER) != null) return

            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            val channel = NotificationChannel(
                CHANNEL_ID_REMINDER,
                "Medication Notifications",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Scheduled inhaler and medication reminder notifications."
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 280, 220, 280)
                setBypassDnd(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                if (soundUri != null) {
                    setSound(
                        soundUri,
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                }
            }
            manager.createNotificationChannel(channel)
        }

        fun postFallbackNotification(
            context: Context,
            alarmId: String,
            medName: String,
            dosageType: String,
            time: String,
        ) {
            postReminderNotification(context, alarmId, medName, dosageType, time)
            val activityIntent = Intent(context, AerionAlarmActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_ALARM_ID, alarmId)
                putExtra(EXTRA_MED_NAME, medName)
                putExtra(EXTRA_DOSAGE_TYPE, dosageType)
                putExtra(EXTRA_TIME, time)
            }
            try {
                context.startActivity(activityIntent)
            } catch (_: Exception) {
            }
        }
    }

    private var mediaPlayer: MediaPlayer? = null
    private var fallbackRingtone: Ringtone? = null
    private var toneGenerator: ToneGenerator? = null
    private var toneHandler: Handler? = null
    private var toneRunnable: Runnable? = null
    private var vibrator: Vibrator? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var previousAlarmVolume: Int? = null

    private var activeAlarmId: String = ""
    private var activeMedName: String = "Medication"
    private var activeDosageType: String = "Reminder"
    private var activeTime: String = "08:00"

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_DISMISS -> {
                val targetId =
                    intent.getStringExtra(EXTRA_ALARM_ID)?.takeIf { it.isNotEmpty() } ?: activeAlarmId
                if (targetId.isNotEmpty()) {
                    AerionAlarmStore.applyMarkTakenAction(this, targetId)
                }
                val extraNotifId = intent.getIntExtra(EXTRA_NOTIFICATION_ID, -1)
                if (extraNotifId > 0) {
                    (getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)
                        ?.cancel(extraNotifId)
                }
                stopAlarmAndShutdown()
                return START_NOT_STICKY
            }

            ACTION_SNOOZE -> {
                val snoozeMins = intent.getIntExtra(EXTRA_SNOOZE_MINUTES, 5)
                val targetId =
                    intent.getStringExtra(EXTRA_ALARM_ID)?.takeIf { it.isNotEmpty() } ?: activeAlarmId
                val targetName =
                    intent.getStringExtra(EXTRA_MED_NAME)?.takeIf { it.isNotEmpty() } ?: activeMedName
                val targetDosage =
                    intent.getStringExtra(EXTRA_DOSAGE_TYPE)?.takeIf { it.isNotEmpty() } ?: activeDosageType
                if (targetId.isNotEmpty()) {
                    AerionAlarmStore.applySnoozeAction(
                        this,
                        targetId,
                        targetName,
                        targetDosage,
                        snoozeMins,
                    )
                }
                val extraNotifId = intent.getIntExtra(EXTRA_NOTIFICATION_ID, -1)
                if (extraNotifId > 0) {
                    (getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)
                        ?.cancel(extraNotifId)
                }
                stopAlarmAndShutdown()
                return START_NOT_STICKY
            }

            ACTION_START -> {
                activeAlarmId = intent.getStringExtra(EXTRA_ALARM_ID) ?: "med_alarm"
                activeMedName = intent.getStringExtra(EXTRA_MED_NAME) ?: "Medication"
                activeDosageType = intent.getStringExtra(EXTRA_DOSAGE_TYPE) ?: "Reminder"
                activeTime = intent.getStringExtra(EXTRA_TIME) ?: "08:00"

                ensureSilentNotificationChannel()
                val notification = buildAlarmNotification()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notification)
                }

                launchAlarmScreenOverlay()
                startAlarmAudioAndVibration()
                return START_NOT_STICKY
            }

            else -> {
                stopSelf()
                return START_NOT_STICKY
            }
        }
    }

    private fun ensureSilentNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing != null) return

        val channel = NotificationChannel(
            CHANNEL_ID,
            "Inhaler & Medication Alarms",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Loud medication alarm alerts."
            setSound(null, null)
            enableVibration(false)
            setBypassDnd(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
    }

    private fun buildAlarmNotification(): Notification {
        val fullScreenIntent = Intent(this, AerionAlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_ALARM_ID, activeAlarmId)
            putExtra(EXTRA_MED_NAME, activeMedName)
            putExtra(EXTRA_DOSAGE_TYPE, activeDosageType)
            putExtra(EXTRA_TIME, activeTime)
        }
        val fullScreenPending = PendingIntent.getActivity(
            this,
            901,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val dismissIntent = Intent(this, AerionAlarmSoundService::class.java).apply {
            action = ACTION_DISMISS
            putExtra(EXTRA_ALARM_ID, activeAlarmId)
        }
        val dismissPending = PendingIntent.getService(
            this,
            902,
            dismissIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val snoozeIntent = Intent(this, AerionAlarmSoundService::class.java).apply {
            action = ACTION_SNOOZE
            putExtra(EXTRA_SNOOZE_MINUTES, 5)
            putExtra(EXTRA_ALARM_ID, activeAlarmId)
            putExtra(EXTRA_MED_NAME, activeMedName)
            putExtra(EXTRA_DOSAGE_TYPE, activeDosageType)
        }
        val snoozePending = PendingIntent.getService(
            this,
            903,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val (compactView, expandedView) = buildAerionStyledRemoteViews(this, activeMedName)
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this).setPriority(Notification.PRIORITY_MAX)
        }

        builder
            .setSmallIcon(R.mipmap.ic_launcher)
            .setColor(Color.parseColor("#A8CFF0"))
            .setContentTitle("Aerion \u2022 Medication Time")
            .setContentText(buildBoldBodySpan(activeMedName))
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fullScreenPending)
            .setFullScreenIntent(fullScreenPending, true)
            .addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, R.mipmap.ic_launcher),
                    "Mark Taken",
                    dismissPending,
                ).build(),
            )
            .addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, R.mipmap.ic_launcher),
                    "Snooze 5 min",
                    snoozePending,
                ).build(),
            )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setCustomContentView(compactView)
            builder.setCustomBigContentView(expandedView)
            builder.setStyle(Notification.DecoratedCustomViewStyle())
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder.setColorized(true)
        }

        return builder.build()
    }

    private fun startAlarmAudioAndVibration() {
        stopPlaybackOnly()

        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (wakeLock == null) {
            wakeLock = pm?.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "Aerion:AlarmSoundWakeLock",
            )
        }
        if (wakeLock?.isHeld != true) {
            wakeLock?.acquire(5 * 60_000L)
        }

        val am = (getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.also {
            audioManager = it
        }
        if (am != null) {
            val currentVol = am.getStreamVolume(AudioManager.STREAM_ALARM)
            val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            val targetVol = max(1, (maxVol * 0.85).toInt())
            if (currentVol == 0 || currentVol < targetVol) {
                previousAlarmVolume = currentVol
                try {
                    am.setStreamVolume(AudioManager.STREAM_ALARM, targetVol, 0)
                } catch (_: Exception) {
                    previousAlarmVolume = null
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val attrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attrs)
                    .build()
                audioFocusRequest = req
                am.requestAudioFocus(req)
            } else {
                @Suppress("DEPRECATION")
                am.requestAudioFocus(
                    null,
                    AudioManager.STREAM_ALARM,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK,
                )
            }
        }

        var startedSound = false
        for (soundUri in resolveCandidateAlarmUris()) {
            try {
                val player = MediaPlayer().apply {
                    setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                    setDataSource(applicationContext, soundUri)
                    isLooping = true
                    prepare()
                    start()
                }
                mediaPlayer = player
                startedSound = true
                break
            } catch (_: Exception) {
                mediaPlayer = null
            }
        }

        if (!startedSound) {
            startedSound = startFallbackRingtone()
        }
        if (!startedSound) {
            startFallbackToneLoop()
        }

        startVibration()
    }

    private fun launchAlarmScreenOverlay() {
        try {
            val activityIntent = Intent(this, AerionAlarmActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_ALARM_ID, activeAlarmId)
                putExtra(EXTRA_MED_NAME, activeMedName)
                putExtra(EXTRA_DOSAGE_TYPE, activeDosageType)
                putExtra(EXTRA_TIME, activeTime)
            }
            startActivity(activityIntent)
        } catch (_: Exception) {
        }
    }

    private fun resolveCandidateAlarmUris(): List<Uri> {
        return listOfNotNull(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
        ).distinct()
    }

    private fun startFallbackRingtone(): Boolean {
        for (uri in resolveCandidateAlarmUris()) {
            try {
                val ringtone = RingtoneManager.getRingtone(applicationContext, uri) ?: continue
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ringtone.isLooping = true
                    ringtone.audioAttributes = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                } else {
                    @Suppress("DEPRECATION")
                    ringtone.streamType = AudioManager.STREAM_ALARM
                }
                ringtone.play()
                fallbackRingtone = ringtone
                return true
            } catch (_: Exception) {
            }
        }
        return false
    }

    private fun startFallbackToneLoop() {
        try {
            val gen = ToneGenerator(AudioManager.STREAM_ALARM, 100)
            toneGenerator = gen
            val handler = Handler(Looper.getMainLooper())
            toneHandler = handler
            val runnable = object : Runnable {
                override fun run() {
                    try {
                        toneGenerator?.startTone(ToneGenerator.TONE_SUP_RINGTONE, 900)
                    } catch (_: Exception) {
                    }
                    toneHandler?.postDelayed(this, 1250L)
                }
            }
            toneRunnable = runnable
            handler.post(runnable)
        } catch (_: Exception) {
        }
    }

    private fun startVibration() {
        val vib: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
        vibrator = vib ?: return
        val pattern = longArrayOf(0, 650, 400, 650, 600)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val effect = VibrationEffect.createWaveform(pattern, 0)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val attrs = android.os.VibrationAttributes.Builder()
                    .setUsage(android.os.VibrationAttributes.USAGE_ALARM)
                    .build()
                vib.vibrate(effect, attrs)
            } else {
                @Suppress("DEPRECATION")
                val attrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                @Suppress("DEPRECATION")
                vib.vibrate(effect, attrs)
            }
        } else {
            @Suppress("DEPRECATION")
            vib.vibrate(pattern, 0)
        }
    }

    private fun stopPlaybackOnly() {
        try {
            toneRunnable?.let { toneHandler?.removeCallbacks(it) }
        } catch (_: Exception) {
        }
        toneRunnable = null
        toneHandler = null

        try {
            toneGenerator?.stopTone()
            toneGenerator?.release()
        } catch (_: Exception) {
        }
        toneGenerator = null

        try {
            fallbackRingtone?.stop()
        } catch (_: Exception) {
        }
        fallbackRingtone = null

        try {
            mediaPlayer?.stop()
        } catch (_: Exception) {
        }
        try {
            mediaPlayer?.release()
        } catch (_: Exception) {
        }
        mediaPlayer = null

        try {
            vibrator?.cancel()
        } catch (_: Exception) {
        }

        val am = audioManager
        val savedVol = previousAlarmVolume
        if (am != null && savedVol != null) {
            try {
                am.setStreamVolume(AudioManager.STREAM_ALARM, savedVol, 0)
            } catch (_: Exception) {
            }
            previousAlarmVolume = null
        }

        if (am != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
                audioFocusRequest = null
            } else {
                @Suppress("DEPRECATION")
                am.abandonAudioFocus(null)
            }
        }
    }

    private fun stopAlarmAndShutdown() {
        stopPlaybackOnly()
        if (wakeLock?.isHeld == true) {
            try {
                wakeLock?.release()
            } catch (_: Exception) {
            }
        }
        sendBroadcast(Intent(ACTION_ALARM_FINISHED).setPackage(packageName))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    override fun onDestroy() {
        stopPlaybackOnly()
        if (wakeLock?.isHeld == true) {
            try {
                wakeLock?.release()
            } catch (_: Exception) {
            }
        }
        super.onDestroy()
    }
}

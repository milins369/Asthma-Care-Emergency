package com.aerion.alarm

import android.app.Activity
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.aerion.R

class AerionAlarmActivity : Activity() {
    private val finishReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            finish()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val filter = IntentFilter(AerionAlarmSoundService.ACTION_ALARM_FINISHED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(finishReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(finishReceiver, filter)
        }

        val alarmId = intent.getStringExtra(AerionAlarmSoundService.EXTRA_ALARM_ID) ?: ""
        val medName = intent.getStringExtra(AerionAlarmSoundService.EXTRA_MED_NAME) ?: "Inhaler"
        val dosageType = intent.getStringExtra(AerionAlarmSoundService.EXTRA_DOSAGE_TYPE) ?: "Medication"
        val time = intent.getStringExtra(AerionAlarmSoundService.EXTRA_TIME) ?: "08:00"
        val notifId = intent.getIntExtra(AerionAlarmSoundService.EXTRA_NOTIFICATION_ID, -1)

        setContentView(buildAerionAlarmView(alarmId, medName, dosageType, time, notifId))
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(finishReceiver)
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    private fun loadFont(fileName: String, fallback: Typeface): Typeface {
        return try {
            Typeface.createFromAsset(assets, "fonts/$fileName")
        } catch (_: Exception) {
            fallback
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics,
        ).toInt()
    }

    private fun buildAerionAlarmView(
        alarmId: String,
        medName: String,
        dosageType: String,
        time24: String,
        notifId: Int,
    ): View {
        val emberBold = loadFont("AmazonEmber-Bold.ttf", Typeface.DEFAULT_BOLD)
        val adobeRegular = loadFont("AdobeClean-Regular.ttf", Typeface.SANS_SERIF)

        // Aerion AQI-style soft pastel Air-Blue ambient gradient background
        val rootBg = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(
                Color.parseColor("#E3EFFB"),
                Color.parseColor("#F5FAFF"),
                Color.parseColor("#FFFFFF"),
            ),
        )

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = rootBg
            setPadding(dp(24), dp(58), dp(24), dp(36))
        }

        // AQI-style Air-Blue ambient squircle card matching notification & Home AQI card
        val aqiBlueCardBg = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(
                Color.parseColor("#D9ECFB"),
                Color.parseColor("#EAF4FD"),
                Color.parseColor("#F6FAFF"),
            ),
        ).apply {
            cornerRadius = dp(28).toFloat()
            setStroke(dp(1), Color.parseColor("#90A8CFF0"))
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = aqiBlueCardBg
            setPadding(dp(22), dp(22), dp(22), dp(24))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }

        // Row 1 inside card: Round Logo + "Aerion • Medication Time" (entire line bold)
        val brandRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val logoFrame = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#A8CFF0"))
            setStroke(dp(2), Color.WHITE)
        }

        val logoView = ImageView(this).apply {
            setImageResource(R.mipmap.ic_launcher_round)
            background = logoFrame
            setPadding(dp(2), dp(2), dp(2), dp(2))
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = LinearLayout.LayoutParams(dp(42), dp(42))
        }

        val brandTitle = TextView(this).apply {
            text = "Aerion \u2022 Medication Time"
            typeface = emberBold
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            setTextColor(Color.BLACK)
            layoutParams = LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1f,
            ).apply {
                marginStart = dp(12)
            }
        }

        brandRow.addView(logoView)
        brandRow.addView(brandTitle)

        // Message line: "{XYZ}(bold) — Take your scheduled dose now."
        val safeName = medName.trim().ifEmpty { "Medication" }
        val messageSpannable = SpannableStringBuilder(safeName).apply {
            setSpan(
                StyleSpan(Typeface.BOLD),
                0,
                safeName.length,
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
            append(" \u2014 Take your scheduled dose now.")
        }

        val messageView = TextView(this).apply {
            text = messageSpannable
            typeface = adobeRegular
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            setTextColor(Color.parseColor("#111827"))
            setLineSpacing(dp(3).toFloat(), 1f)
            setPadding(dp(54), dp(8), 0, 0)
        }

        val dosageChipBg = GradientDrawable().apply {
            setColor(Color.parseColor("#B3FFFFFF"))
            cornerRadius = dp(999).toFloat()
        }
        val dosagePill = TextView(this).apply {
            text = "$dosageType \u2022 ${formatTime12(time24)}"
            typeface = emberBold
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f)
            setTextColor(Color.BLACK)
            background = dosageChipBg
            setPadding(dp(14), dp(7), dp(14), dp(7))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                marginStart = dp(54)
                topMargin = dp(14)
            }
        }

        card.addView(brandRow)
        card.addView(messageView)
        card.addView(dosagePill)

        val timeText = TextView(this).apply {
            text = formatTime12(time24)
            typeface = emberBold
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 50f)
            setTextColor(Color.BLACK)
            gravity = Gravity.CENTER
            setPadding(0, dp(38), 0, dp(8))
        }

        val spacer = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f,
            )
        }

        val takenBg = GradientDrawable().apply {
            setColor(Color.parseColor("#A8CFF0"))
            cornerRadius = dp(999).toFloat()
        }
        val takenBtn = Button(this).apply {
            text = "Mark Taken"
            typeface = emberBold
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            setTextColor(Color.BLACK)
            isAllCaps = false
            background = takenBg
            stateListAnimator = null
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(58),
            ).apply {
                bottomMargin = dp(14)
            }
            setOnClickListener {
                if (notifId > 0) {
                    (getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)
                        ?.cancel(notifId)
                }
                val svcIntent =
                    Intent(this@AerionAlarmActivity, AerionAlarmSoundService::class.java).apply {
                        action = AerionAlarmSoundService.ACTION_DISMISS
                        putExtra(AerionAlarmSoundService.EXTRA_ALARM_ID, alarmId)
                    }
                startService(svcIntent)
                finish()
            }
        }

        val snoozeBg = GradientDrawable().apply {
            setColor(Color.parseColor("#FFECB5"))
            cornerRadius = dp(999).toFloat()
        }
        val snoozeBtn = Button(this).apply {
            text = "Snooze 5 min"
            typeface = emberBold
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            setTextColor(Color.BLACK)
            isAllCaps = false
            background = snoozeBg
            stateListAnimator = null
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(54),
            )
            setOnClickListener {
                if (notifId > 0) {
                    (getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)
                        ?.cancel(notifId)
                }
                val svcIntent =
                    Intent(this@AerionAlarmActivity, AerionAlarmSoundService::class.java).apply {
                        action = AerionAlarmSoundService.ACTION_SNOOZE
                        putExtra(AerionAlarmSoundService.EXTRA_SNOOZE_MINUTES, 5)
                        putExtra(AerionAlarmSoundService.EXTRA_ALARM_ID, alarmId)
                        putExtra(AerionAlarmSoundService.EXTRA_MED_NAME, medName)
                        putExtra(AerionAlarmSoundService.EXTRA_DOSAGE_TYPE, dosageType)
                    }
                startService(svcIntent)
                finish()
            }
        }

        root.addView(card)
        root.addView(timeText)
        root.addView(spacer)
        root.addView(takenBtn)
        root.addView(snoozeBtn)
        return root
    }

    private fun formatTime12(hhmm: String): String {
        val parts = hhmm.split(":")
        val h = parts.getOrNull(0)?.toIntOrNull() ?: 8
        val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
        val suffix = if (h >= 12) "PM" else "AM"
        val displayH = if (h % 12 == 0) 12 else h % 12
        return String.format("%d:%02d %s", displayH, m, suffix)
    }
}

package com.aerion.video

import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.AudioAttributes
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.RCTModernEventEmitter

/**
 * Hardware-accelerated TextureView-based video container so MULTIPLE inhaler technique
 * videos can sit inside the same ScrollView simultaneously with ZERO SurfaceView overlap,
 * clipping cleanly inside rounded cards and showing each video's own poster thumbnail.
 */
class AerionVideoContainer(private val reactCtx: ThemedReactContext) : FrameLayout(reactCtx) {
    private val textureView = TextureView(reactCtx)
    private val posterView = ImageView(reactCtx).apply {
        scaleType = ImageView.ScaleType.FIT_CENTER
        visibility = View.VISIBLE
    }

    private var mediaPlayer: MediaPlayer? = null
    private var videoSurface: Surface? = null
    private var loadedRawName: String = ""
    private var loadedResId: Int = 0
    private var isPausedProp: Boolean = true
    private var isPrepared: Boolean = false
    private var videoWidth: Int = 0
    private var videoHeight: Int = 0
    private var posterBitmap: Bitmap? = null

    private val progressHandler = Handler(Looper.getMainLooper())
    private val progressRunnable = object : Runnable {
        override fun run() {
            val mp = mediaPlayer
            if (isPrepared && mp != null) {
                try {
                    if (mp.isPlaying) {
                        emitEvent(
                            "onVideoProgress",
                            Arguments.createMap().apply {
                                putDouble("positionMs", mp.currentPosition.toDouble())
                                putDouble("durationMs", mp.duration.toDouble())
                            },
                        )
                    }
                } catch (_: Exception) {
                }
            }
            progressHandler.postDelayed(this, 350L)
        }
    }

    init {
        setBackgroundColor(0xFF000000.toInt())
        clipChildren = true
        clipToPadding = true

        val matchParent = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT, Gravity.CENTER)
        addView(textureView, matchParent)
        addView(posterView, matchParent)

        textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
                videoSurface?.release()
                videoSurface = Surface(surface)
                applyAspectTransform(width, height)
                preparePlayerIfReady()
            }

            override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
                applyAspectTransform(width, height)
            }

            override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
                releasePlayer()
                videoSurface?.release()
                videoSurface = null
                return true
            }

            override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}
        }
    }

    private fun applyAspectTransform(viewW: Int, viewH: Int) {
        if (viewW <= 0 || viewH <= 0 || videoWidth <= 0 || videoHeight <= 0) {
            return
        }
        val viewRatio = viewW.toFloat() / viewH.toFloat()
        val videoRatio = videoWidth.toFloat() / videoHeight.toFloat()
        val scaleX: Float
        val scaleY: Float
        if (videoRatio > viewRatio) {
            scaleX = 1f
            scaleY = viewRatio / videoRatio
        } else {
            scaleX = videoRatio / viewRatio
            scaleY = 1f
        }
        val matrix = Matrix()
        matrix.setScale(scaleX, scaleY, viewW / 2f, viewH / 2f)
        textureView.setTransform(matrix)
    }

    private fun emitEvent(name: String, data: com.facebook.react.bridge.WritableMap) {
        try {
            val dispatcher = com.facebook.react.uimanager.UIManagerHelper.getEventDispatcherForReactTag(reactCtx, id)
            dispatcher?.dispatchEvent(SimpleVideoEvent(id, name, data))
        } catch (_: Exception) {
        }
    }

    private class SimpleVideoEvent(
        viewTag: Int,
        private val eventNameStr: String,
        private val params: com.facebook.react.bridge.WritableMap,
    ) : com.facebook.react.uimanager.events.Event<SimpleVideoEvent>(viewTag) {
        override fun getEventName(): String = eventNameStr
        override fun getEventData(): com.facebook.react.bridge.WritableMap = params
        override fun dispatchModern(rctEventEmitter: RCTModernEventEmitter) {
            rctEventEmitter.receiveEvent(surfaceId, viewTag, eventName, params)
        }
    }

    fun loadRawVideo(rawName: String) {
        val clean = rawName.trim().lowercase()
        if (clean.isBlank() || clean == loadedRawName) return
        val resId = reactCtx.resources.getIdentifier(clean, "raw", reactCtx.packageName)
        if (resId == 0) {
            emitEvent(
                "onVideoError",
                Arguments.createMap().apply {
                    putString("message", "Video resource not found.")
                },
            )
            return
        }

        loadedRawName = clean
        loadedResId = resId
        isPrepared = false
        releasePlayer()
        posterView.visibility = View.VISIBLE

        // Decode this specific video's poster frame on a background thread
        Thread {
            var retriever: MediaMetadataRetriever? = null
            try {
                retriever = MediaMetadataRetriever()
                val uri = Uri.parse("android.resource://${reactCtx.packageName}/$resId")
                retriever.setDataSource(reactCtx, uri)
                val bmp = retriever.getFrameAtTime(1_000_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    ?: retriever.getFrameAtTime(0L)
                val durStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                val wStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
                val hStr = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
                val durMs = durStr?.toDoubleOrNull() ?: 0.0
                val vw = wStr?.toIntOrNull() ?: 0
                val vh = hStr?.toIntOrNull() ?: 0
                progressHandler.post {
                    if (loadedResId != resId) return@post
                    if (vw > 0 && vh > 0) {
                        videoWidth = vw
                        videoHeight = vh
                        applyAspectTransform(textureView.width, textureView.height)
                    }
                    posterBitmap = bmp
                    posterView.setImageBitmap(bmp)
                    posterView.visibility = if (isPausedProp) View.VISIBLE else View.GONE
                    if (durMs > 0) {
                        emitEvent(
                            "onVideoLoad",
                            Arguments.createMap().apply {
                                putDouble("durationMs", durMs)
                            },
                        )
                    }
                }
            } catch (_: Exception) {
            } finally {
                try {
                    retriever?.release()
                } catch (_: Exception) {
                }
            }
        }.start()

        if (!isPausedProp) {
            preparePlayerIfReady()
        }
    }

    private fun preparePlayerIfReady() {
        val surface = videoSurface ?: return
        if (loadedResId == 0 || mediaPlayer != null) return
        if (isPausedProp) return

        try {
            val mp = MediaPlayer()
            val uri = Uri.parse("android.resource://${reactCtx.packageName}/$loadedResId")
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                    .build(),
            )
            mp.setDataSource(reactCtx, uri)
            mp.setSurface(surface)
            mp.isLooping = false
            mp.setOnPreparedListener { player ->
                if (mediaPlayer !== player) return@setOnPreparedListener
                isPrepared = true
                videoWidth = player.videoWidth
                videoHeight = player.videoHeight
                applyAspectTransform(textureView.width, textureView.height)
                emitEvent(
                    "onVideoLoad",
                    Arguments.createMap().apply {
                        putDouble("durationMs", player.duration.toDouble())
                    },
                )
                if (!isPausedProp) {
                    posterView.visibility = View.GONE
                    player.start()
                    progressHandler.removeCallbacks(progressRunnable)
                    progressHandler.post(progressRunnable)
                }
            }
            mp.setOnCompletionListener {
                posterView.visibility = View.VISIBLE
                emitEvent("onVideoEnd", Arguments.createMap())
            }
            mp.setOnErrorListener { _, what, extra ->
                emitEvent(
                    "onVideoError",
                    Arguments.createMap().apply {
                        putInt("what", what)
                        putInt("extra", extra)
                    },
                )
                true
            }
            mediaPlayer = mp
            mp.prepareAsync()
        } catch (exc: Exception) {
            releasePlayer()
            emitEvent(
                "onVideoError",
                Arguments.createMap().apply {
                    putString("message", exc.message ?: "Unable to play video.")
                },
            )
        }
    }

    private fun releasePlayer() {
        progressHandler.removeCallbacks(progressRunnable)
        isPrepared = false
        val mp = mediaPlayer
        mediaPlayer = null
        if (mp != null) {
            try {
                if (mp.isPlaying) mp.stop()
            } catch (_: Exception) {
            }
            try {
                mp.reset()
                mp.release()
            } catch (_: Exception) {
            }
        }
    }

    fun setPaused(paused: Boolean) {
        isPausedProp = paused
        val mp = mediaPlayer
        if (paused) {
            if (isPrepared && mp != null) {
                try {
                    if (mp.isPlaying) mp.pause()
                } catch (_: Exception) {
                }
            }
            return
        }
        if (mp == null) {
            preparePlayerIfReady()
        } else if (isPrepared) {
            posterView.visibility = View.GONE
            try {
                if (!mp.isPlaying) {
                    mp.start()
                    progressHandler.removeCallbacks(progressRunnable)
                    progressHandler.post(progressRunnable)
                }
            } catch (_: Exception) {
            }
        }
    }

    fun seekToMs(ms: Int) {
        val mp = mediaPlayer
        if (isPrepared && mp != null) {
            try {
                mp.seekTo(ms.coerceAtLeast(0))
                emitEvent(
                    "onVideoProgress",
                    Arguments.createMap().apply {
                        putDouble("positionMs", ms.coerceAtLeast(0).toDouble())
                        putDouble("durationMs", mp.duration.toDouble())
                    },
                )
            } catch (_: Exception) {
            }
        }
    }

    fun restartVideo() {
        isPausedProp = false
        if (mediaPlayer == null) {
            preparePlayerIfReady()
        } else if (isPrepared) {
            seekToMs(0)
            posterView.visibility = View.GONE
            try {
                mediaPlayer?.start()
                progressHandler.removeCallbacks(progressRunnable)
                progressHandler.post(progressRunnable)
            } catch (_: Exception) {
            }
        }
    }

    fun cleanup() {
        releasePlayer()
        videoSurface?.release()
        videoSurface = null
        posterBitmap = null
    }
}

class AerionVideoViewManager : SimpleViewManager<AerionVideoContainer>() {
    override fun getName(): String = "AerionVideoView"

    override fun createViewInstance(reactContext: ThemedReactContext): AerionVideoContainer {
        return AerionVideoContainer(reactContext)
    }

    @ReactProp(name = "rawName")
    fun setRawName(view: AerionVideoContainer, rawName: String?) {
        view.loadRawVideo(rawName ?: "")
    }

    @ReactProp(name = "paused", defaultBoolean = true)
    fun setPaused(view: AerionVideoContainer, paused: Boolean) {
        view.setPaused(paused)
    }

    override fun receiveCommand(root: AerionVideoContainer, commandId: String?, args: ReadableArray?) {
        when (commandId) {
            "seekTo" -> root.seekToMs(args?.getDouble(0)?.toInt() ?: 0)
            "restart" -> root.restartVideo()
        }
    }

    override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any>? {
        return hashMapOf(
            "onVideoLoad" to hashMapOf("registrationName" to "onVideoLoad"),
            "onVideoProgress" to hashMapOf("registrationName" to "onVideoProgress"),
            "onVideoEnd" to hashMapOf("registrationName" to "onVideoEnd"),
            "onVideoError" to hashMapOf("registrationName" to "onVideoError"),
        )
    }

    override fun onDropViewInstance(view: AerionVideoContainer) {
        view.cleanup()
        super.onDropViewInstance(view)
    }
}

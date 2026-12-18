package com.aerion.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.Shader
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import java.util.Collections
import java.util.WeakHashMap
import kotlin.math.ceil
import kotlin.math.max

/**
 * Live Apple-style frosted backdrop blur leaf view for Android 12+ (API 31+):
 * - Uses GPU RenderNode + chained ColorMatrix saturation (1.75x) + Gaussian RenderEffect blur
 * - Maps global screen coordinates cleanly across both Activity windows and RN <Modal> Dialogs
 * - Excludes ALL blur views and their ancestor subtrees in the target window so HWUI RenderNodes never cycle
 */
class AerionBackdropBlurView(context: Context) : View(context) {
    private var blurRadiusPx: Float = 16.5f
    private var saturationLevel: Float = 1.75f
    private var activeScaleFactor: Float = 6f
    private var appliedEffectKey: String = ""
    private var excludeAncestors: Int = 1
    private var isRecording: Boolean = false
    private var needsSnapshot: Boolean = true
    private var isAttached: Boolean = false
    private var activeAnimationUntilMs: Long = 0L
    private var lastSelfX: Int = Int.MIN_VALUE
    private var lastSelfY: Int = Int.MIN_VALUE
    private var lastSelfW: Int = -1
    private var lastSelfH: Int = -1
    private var lastRootW: Int = -1
    private var lastRootH: Int = -1

    private val blurNode: RenderNode? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            RenderNode("AerionBackdropBlurNode")
        } else {
            null
        }

    private val locSelf = IntArray(2)
    private val locRoot = IntArray(2)

    companion object {
        private var globalRecordingDepth: Int = 0
        private val allInstances: MutableSet<AerionBackdropBlurView> =
            Collections.synchronizedSet(Collections.newSetFromMap(WeakHashMap()))
    }

    private val scrollListener = ViewTreeObserver.OnScrollChangedListener {
        requestBlurRefresh(240L)
    }

    private val globalLayoutListener = ViewTreeObserver.OnGlobalLayoutListener {
        requestBlurRefresh(240L)
    }

    private val preDrawListener = ViewTreeObserver.OnPreDrawListener {
        if (isAttached && width > 0 && height > 0) {
            val now = SystemClock.uptimeMillis()
            getLocationOnScreen(locSelf)
            val root = resolveActivityContentRoot()
            val rootW = root?.width ?: -1
            val rootH = root?.height ?: -1
            val movedOrResized =
                locSelf[0] != lastSelfX ||
                    locSelf[1] != lastSelfY ||
                    width != lastSelfW ||
                    height != lastSelfH ||
                    rootW != lastRootW ||
                    rootH != lastRootH
            val missingDisplayList =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && blurNode?.hasDisplayList() == false

            if (needsSnapshot || movedOrResized || missingDisplayList || now < activeAnimationUntilMs) {
                recordBackdrop()
                if (movedOrResized || now < activeAnimationUntilMs) {
                    invalidate()
                }
            }
        }
        true
    }

    init {
        setWillNotDraw(false)
        allInstances.add(this)
    }

    fun setBlurRadius(radiusDp: Float) {
        val clamped = radiusDp.coerceIn(2f, 54f)
        if (clamped <= 16f) {
            // Subtle frosted backdrop mode: lower downscale keeps background layout recognizable yet visibly blurred
            activeScaleFactor = 2.5f
            blurRadiusPx = (clamped * 0.44f).coerceIn(1.5f, 7.5f)
            saturationLevel = 1.15f
        } else {
            // Total Apple frosted glass mode: 1/6 scale + rich saturation washes underlying text into creamy color mist
            activeScaleFactor = 6f
            blurRadiusPx = (clamped * 0.40f).coerceIn(5f, 20f)
            saturationLevel = 1.75f
        }
        requestBlurRefresh(200L)
    }

    fun setExcludeAncestors(levels: Int) {
        excludeAncestors = levels.coerceIn(1, 5)
        requestBlurRefresh(180L)
    }

    private fun requestBlurRefresh(animationWindowMs: Long = 300L) {
        if (!isAttached || isRecording) return
        needsSnapshot = true
        val targetUntil = SystemClock.uptimeMillis() + animationWindowMs
        if (targetUntil > activeAnimationUntilMs) {
            activeAnimationUntilMs = targetUntil
        }
        invalidate()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        isAttached = true
        lastSelfX = Int.MIN_VALUE
        lastSelfY = Int.MIN_VALUE
        activeAnimationUntilMs = SystemClock.uptimeMillis() + 800L
        needsSnapshot = true
        val observer = viewTreeObserver
        if (observer.isAlive) {
            observer.addOnScrollChangedListener(scrollListener)
            observer.addOnGlobalLayoutListener(globalLayoutListener)
            observer.addOnPreDrawListener(preDrawListener)
        }
        postDelayed({ requestBlurRefresh(450L) }, 80L)
        postDelayed({ requestBlurRefresh(350L) }, 260L)
    }

    override fun onDetachedFromWindow() {
        isAttached = false
        val observer = viewTreeObserver
        if (observer.isAlive) {
            observer.removeOnScrollChangedListener(scrollListener)
            observer.removeOnGlobalLayoutListener(globalLayoutListener)
            observer.removeOnPreDrawListener(preDrawListener)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            blurNode?.discardDisplayList()
        }
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        requestBlurRefresh(350L)
    }

    override fun draw(canvas: Canvas) {
        if (isRecording || globalRecordingDepth > 0) {
            return
        }
        super.draw(canvas)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val node = blurNode ?: return
        if (!canvas.isHardwareAccelerated) return
        if (!node.hasDisplayList()) {
            recordBackdrop()
        }
        if (!node.hasDisplayList()) return

        canvas.save()
        canvas.scale(activeScaleFactor, activeScaleFactor)
        canvas.drawRenderNode(node)
        canvas.restore()
    }

    private fun resolveExcludedAncestor(): View {
        var current: View = this
        for (step in 0 until excludeAncestors) {
            val nextParent = current.parent as? View ?: break
            current = nextParent
        }
        return current
    }

    private fun recordBackdrop() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val node = blurNode ?: return
        if (!isAttachedToWindow || isRecording || globalRecordingDepth > 0 || width <= 0 || height <= 0) {
            return
        }

        val targetRoot = resolveActivityContentRoot() ?: return
        if (targetRoot.width <= 0 || targetRoot.height <= 0) return

        // Gather ALL blur views & their ancestor paths under targetRoot so no sibling BlurNode
        // is ever replayed via a parent ViewGroup's cached RenderNode (prevents HWUI graph cycles).
        val allAncestors = HashSet<View>()
        val allExcluded = HashSet<View>()
        val snapshotInstances = synchronized(allInstances) { allInstances.toList() }

        for (blurInstance in snapshotInstances) {
            if (!blurInstance.isAttachedToWindow || blurInstance.width <= 0 || blurInstance.height <= 0) {
                continue
            }
            allExcluded.add(blurInstance)
            val excludedSubtree = blurInstance.resolveExcludedAncestor()
            val excludedAncestorsToRoot = collectAncestorsUpTo(excludedSubtree, targetRoot)
            val selfAncestorsToRoot = collectAncestorsUpTo(blurInstance, targetRoot)

            if (excludedAncestorsToRoot.isNotEmpty() || selfAncestorsToRoot.isNotEmpty()) {
                allExcluded.add(excludedSubtree)
                allAncestors.addAll(excludedAncestorsToRoot)
                allAncestors.addAll(selfAncestorsToRoot)
            }
        }
        // Always guarantee this blur view and its own excluded subtree stay skipped
        allExcluded.add(this)
        val ownSubtree = resolveExcludedAncestor()
        allExcluded.add(ownSubtree)
        allAncestors.addAll(collectAncestorsUpTo(ownSubtree, targetRoot))
        allAncestors.addAll(collectAncestorsUpTo(this, targetRoot))

        getLocationOnScreen(locSelf)
        targetRoot.getLocationOnScreen(locRoot)
        lastSelfX = locSelf[0]
        lastSelfY = locSelf[1]
        lastSelfW = width
        lastSelfH = height
        lastRootW = targetRoot.width
        lastRootH = targetRoot.height
        val dx = (locRoot[0] - locSelf[0]).toFloat()
        val dy = (locRoot[1] - locSelf[1]).toFloat()

        val scale = activeScaleFactor
        val downW = max(1, ceil((width / scale).toDouble()).toInt())
        val downH = max(1, ceil((height / scale).toDouble()).toInt())

        isRecording = true
        globalRecordingDepth++
        needsSnapshot = false
        try {
            node.setPosition(0, 0, downW, downH)
            node.clipToBounds = true
            val effectKey = "$blurRadiusPx:$saturationLevel"
            if (appliedEffectKey != effectKey) {
                appliedEffectKey = effectKey
                val blurEffect = RenderEffect.createBlurEffect(
                    blurRadiusPx,
                    blurRadiusPx,
                    Shader.TileMode.CLAMP,
                )
                val satMatrix = ColorMatrix().apply { setSaturation(saturationLevel) }
                val satEffect = RenderEffect.createColorFilterEffect(
                    ColorMatrixColorFilter(satMatrix),
                )
                node.setRenderEffect(RenderEffect.createChainEffect(blurEffect, satEffect))
            }

            val recCanvas = node.beginRecording(downW, downH)
            recCanvas.drawColor(Color.WHITE)
            recCanvas.save()
            recCanvas.scale(1f / scale, 1f / scale)
            recCanvas.translate(dx, dy)
            drawViewTreeSkipping(targetRoot, recCanvas, allExcluded, allAncestors)
            recCanvas.restore()
        } catch (_: Throwable) {
            // Safely fall back to translucent frosted surface tint
        } finally {
            try {
                node.endRecording()
            } catch (_: Throwable) {
            }
            isRecording = false
            if (globalRecordingDepth > 0) {
                globalRecordingDepth--
            }
        }
    }

    private fun resolveActivityContentRoot(): ViewGroup? {
        var ctx: Context? = context
        while (ctx is ContextWrapper) {
            if (ctx is Activity) {
                val content = ctx.window?.decorView?.findViewById<ViewGroup>(android.R.id.content)
                if (content != null) return content
                return ctx.window?.decorView as? ViewGroup
            }
            ctx = ctx.baseContext
        }
        return rootView as? ViewGroup
    }

    private fun collectAncestorsUpTo(start: View, root: ViewGroup): Set<View> {
        val set = HashSet<View>()
        var current = start.parent
        var reachedRoot = false
        while (current is View) {
            set.add(current)
            if (current === root) {
                reachedRoot = true
                break
            }
            current = current.parent
        }
        return if (reachedRoot) set else emptySet()
    }

    private fun drawViewTreeSkipping(
        view: View,
        canvas: Canvas,
        excludedSet: Set<View>,
        ancestorSet: Set<View>,
    ) {
        if (view is AerionBackdropBlurView || excludedSet.contains(view) || view.visibility != VISIBLE || view.alpha <= 0f) {
            return
        }
        if (view is ViewGroup && ancestorSet.contains(view)) {
            val bg = view.background
            if (bg != null) {
                bg.setBounds(0, 0, view.width, view.height)
                bg.draw(canvas)
            }
            for (i in 0 until view.childCount) {
                val child = view.getChildAt(i)
                if (child is AerionBackdropBlurView || excludedSet.contains(child) || child.visibility != VISIBLE || child.alpha <= 0f) {
                    continue
                }
                val save = canvas.save()
                canvas.translate(
                    child.left.toFloat() - view.scrollX,
                    child.top.toFloat() - view.scrollY,
                )
                if (!child.matrix.isIdentity) {
                    canvas.concat(child.matrix)
                }
                drawViewTreeSkipping(child, canvas, excludedSet, ancestorSet)
                canvas.restoreToCount(save)
            }
        } else {
            view.draw(canvas)
        }
    }
}

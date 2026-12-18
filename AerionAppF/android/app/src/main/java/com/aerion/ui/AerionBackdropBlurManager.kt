package com.aerion.ui

import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class AerionBackdropBlurManager : SimpleViewManager<AerionBackdropBlurView>() {
    override fun getName(): String = "AerionBackdropBlur"

    override fun createViewInstance(reactContext: ThemedReactContext): AerionBackdropBlurView {
        return AerionBackdropBlurView(reactContext)
    }

    @ReactProp(name = "blurRadius", defaultFloat = 32f)
    fun setBlurRadius(view: AerionBackdropBlurView, blurRadius: Float) {
        view.setBlurRadius(blurRadius)
    }

    @ReactProp(name = "excludeAncestors", defaultInt = 1)
    fun setExcludeAncestors(view: AerionBackdropBlurView, levels: Int) {
        view.setExcludeAncestors(levels)
    }
}

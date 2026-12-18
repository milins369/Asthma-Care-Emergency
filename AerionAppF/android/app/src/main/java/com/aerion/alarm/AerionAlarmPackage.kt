package com.aerion.alarm

import com.aerion.audio.AerionAudioModule
import com.aerion.ui.AerionBackdropBlurManager
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class AerionAlarmPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(AerionAlarmModule(reactContext), AerionAudioModule(reactContext))
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return listOf(AerionBackdropBlurManager())
    }
}

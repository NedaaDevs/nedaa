package dev.nedaa.android

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

// Loads a package that react-native.config.js links into some build types only.
// A build without the class gets a package that adds nothing.
object BuildTypePackage {
  @JvmStatic
  fun load(className: String): ReactPackage =
    try {
      Class.forName(className).getDeclaredConstructor().newInstance() as ReactPackage
    } catch (_: ClassNotFoundException) {
      Empty
    }

  private object Empty : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = emptyList()

    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
  }
}

package expo.modules.screenreaderfocus

import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoScreenReaderFocusModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExpoScreenReaderFocus")

    AsyncFunction("restoreFocus") { view: View ->
      // The dismiss commit makes the opener visible to Android's accessibility tree.
      view.post {
        if (view.isShown && view.isAttachedToWindow) {
          view.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
        }
      }
      Unit
    }.runOnQueue(Queues.MAIN)
  }
}

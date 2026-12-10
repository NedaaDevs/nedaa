package dev.nedaa.android.widgets.common

import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

// Gradle runs unit tests from the app module; paths are relative to it.
object ManifestWidgets {
    private const val ANDROID_NS = "http://schemas.android.com/apk/res/android"

    private fun parse(path: String): Element =
        DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
            .newDocumentBuilder().parse(File(path)).documentElement

    /** Receiver class name to the widget info XML it declares. */
    val declared: Map<String, Element> by lazy {
        val manifest = parse("src/main/AndroidManifest.xml")
        val pkg = "dev.nedaa.android"
        val receivers = manifest.getElementsByTagName("receiver")
        (0 until receivers.length).map { receivers.item(it) as Element }.mapNotNull { receiver ->
            val meta = receiver.getElementsByTagName("meta-data")
            val provider = (0 until meta.length).map { meta.item(it) as Element }
                .firstOrNull { it.getAttributeNS(ANDROID_NS, "name") == "android.appwidget.provider" }
                ?: return@mapNotNull null
            val name = receiver.getAttributeNS(ANDROID_NS, "name").let { if (it.startsWith(".")) pkg + it else it }
            val xml = provider.getAttributeNS(ANDROID_NS, "resource").removePrefix("@xml/")
            name to parse("src/main/res/xml/$xml.xml")
        }.toMap()
    }

    fun Element.attr(name: String): String = getAttributeNS(ANDROID_NS, name)
    fun Element.dp(name: String): Float = attr(name).removeSuffix("dp").toFloat()
    fun Element.hiddenFromPicker(): Boolean = attr("widgetFeatures").split("|").contains("hide_from_picker")
}

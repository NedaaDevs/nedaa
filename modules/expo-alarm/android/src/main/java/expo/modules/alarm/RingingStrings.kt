package expo.modules.alarm

import expo.modules.alarm.RingingScreen.AlarmName
import expo.modules.alarm.RingingScreen.Announcement
import expo.modules.alarm.RingingScreen.Heading
import expo.modules.alarm.RingingScreen.Name
import expo.modules.alarm.RingingScreen.Prayer
import expo.modules.alarm.RingingScreen.SnoozePlace
import expo.modules.alarm.RingingScreen.Type

// The string each ringing key draws, pinned by ringing-strings.tsv.
internal object RingingStrings {

    fun of(prayer: Prayer): Int = when (prayer) {
        Prayer.FAJR -> R.string.overlay_prayer_fajr
        Prayer.JUMUAH -> R.string.overlay_ringing_jumuah
    }

    fun of(alarm: AlarmName): Int = when (alarm) {
        AlarmName.FAJR -> R.string.overlay_ringing_fajr_alarm
        AlarmName.FRIDAY -> R.string.overlay_ringing_friday_alarm
        AlarmName.CUSTOM -> R.string.overlay_ringing_alarm
    }

    fun of(name: Name): Int = when (name) {
        is Prayer -> of(name)
        is AlarmName -> of(name)
    }

    fun of(heading: Heading): Int = when (heading) {
        Heading.CURRENT_TIME -> R.string.overlay_ringing_current_time
        Heading.RINGING_AT -> R.string.overlay_ringing_at
    }

    fun of(announcement: Announcement): Int = when (announcement) {
        Announcement.PRAYER -> R.string.overlay_ringing_announcement
        Announcement.CUSTOM -> R.string.overlay_ringing_custom
    }

    // The button draws its own plurals; the other places are one line.
    fun of(place: SnoozePlace): Int? = when (place) {
        SnoozePlace.BUTTON -> null
        SnoozePlace.USED_UP -> R.string.overlay_ringing_snooze_used_up
        SnoozePlace.OFF -> R.string.overlay_ringing_snooze_off
    }

    // Words said in Arabic in every locale; their meaning is a string.
    class Saying(val words: String, val meaning: Int)

    // The adhan's words while an alarm rings, as JS RINGING_CALL, pinned by ringing-call.tsv.
    fun callOf(type: Type): Saying? = when (type) {
        Type.FAJR -> Saying(words = "الصلاة خيرٌ من النوم", meaning = R.string.overlay_ringing_fajr_call)
        Type.JUMMAH, Type.CUSTOM -> null
    }

    // A dhikr is said in Arabic in every locale; its meaning is a string.
    class Greeting(val title: Int, val line: Int, val dhikr: String, val meaning: Int)

    // The solved page's greeting, as JS ALARM_GREETING, pinned by alarm-greeting.tsv.
    fun greetingOf(type: Type): Greeting? = when (type) {
        Type.FAJR -> Greeting(
            title = R.string.overlay_greeting_fajr,
            line = R.string.overlay_greeting_fajr_line,
            dhikr = "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور",
            meaning = R.string.overlay_dhikr_fajr,
        )
        Type.JUMMAH -> Greeting(
            title = R.string.overlay_greeting_friday,
            line = R.string.overlay_greeting_friday_line,
            dhikr = "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ",
            meaning = R.string.overlay_dhikr_friday,
        )
        Type.CUSTOM -> null
    }
}

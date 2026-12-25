package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

// Each ringing rule's locale key draws the resource ringing-strings.tsv names.
class RingingStringsTest {

    private fun stringNamed(name: String): Int = R.string::class.java.getField(name).getInt(null)

    @Test
    fun everyKeyDrawsItsNamedString() {
        val byKey = sharedTable("ringing-strings.tsv").associate { (key, resource) -> key to resource }
        // Through the Name overload the header view calls.
        val names: List<RingingScreen.Name> = RingingScreen.Prayer.entries + RingingScreen.AlarmName.entries
        val drawn = names.map { it.key to RingingStrings.of(it) } +
            RingingScreen.Heading.entries.map { it.key to RingingStrings.of(it) } +
            RingingScreen.Announcement.entries.map { it.key to RingingStrings.of(it) } +
            RingingScreen.SnoozePlace.entries.mapNotNull { place -> RingingStrings.of(place)?.let { place.key to it } }
        assertEquals(byKey.keys, drawn.map { it.first }.toSet())
        for ((key, id) in drawn) assertEquals(key, stringNamed(byKey.getValue(key)), id)
    }

    @Test
    fun eachAlarmRingsWithTheCallItsRowNames() {
        val rows = sharedTable("ringing-call.tsv")
        assertEquals(RingingScreen.Type.entries.map { it.id }.toSet(), rows.map { it.first() }.toSet())
        for ((type, words, meaning) in rows) {
            val call = RingingStrings.callOf(RingingScreen.typeOf(type))
            if (words == FIXTURE_NONE) {
                assertNull(type, call)
                continue
            }
            checkNotNull(call) { type }
            assertEquals(type, words, call.words)
            assertEquals(type, stringNamed(meaning), call.meaning)
        }
    }

    @Test
    fun eachAlarmEndsOnTheGreetingItsRowNames() {
        val rows = sharedTable("alarm-greeting.tsv")
        assertEquals(RingingScreen.Type.entries.map { it.id }.toSet(), rows.map { it.first() }.toSet())
        for ((type, title, line, meaning, dhikr) in rows) {
            val greeting = RingingStrings.greetingOf(RingingScreen.typeOf(type))
            if (title == FIXTURE_NONE) {
                assertNull(type, greeting)
                continue
            }
            checkNotNull(greeting) { type }
            assertEquals(type, listOf(title, line).map(::stringNamed), listOf(greeting.title, greeting.line))
            assertEquals(type, dhikr.takeIf { it != FIXTURE_NONE }, greeting.dhikr?.words)
            assertEquals(type, meaning.takeIf { it != FIXTURE_NONE }?.let(::stringNamed), greeting.dhikr?.meaning)
        }
    }
}

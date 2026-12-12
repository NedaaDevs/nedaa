package dev.nedaa.android.widgets.common

import android.content.SharedPreferences
import expo.modules.widgets.SettingCommit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// SharedPreferences puts an edit in memory before it writes the file; this one
// fails the file write when [diskFails] is set, as a full disk would.
private class Prefs(var diskFails: Boolean = false) : SharedPreferences {
    val memory = mutableMapOf<String, Any?>()

    override fun contains(key: String) = key in memory
    override fun getBoolean(key: String, defValue: Boolean) = memory[key] as? Boolean ?: defValue
    override fun getAll(): Map<String, *> = memory
    override fun getString(key: String, defValue: String?) = defValue
    override fun getStringSet(key: String, defValues: MutableSet<String>?) = defValues
    override fun getInt(key: String, defValue: Int) = defValue
    override fun getLong(key: String, defValue: Long) = defValue
    override fun getFloat(key: String, defValue: Float) = defValue
    override fun registerOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener) {}
    override fun unregisterOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener) {}

    override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
        val puts = mutableMapOf<String, Any?>()
        val removes = mutableSetOf<String>()
        override fun putBoolean(key: String, value: Boolean) = apply { puts[key] = value }
        override fun remove(key: String) = apply { removes += key }
        override fun putString(key: String, value: String?) = this
        override fun putStringSet(key: String, values: MutableSet<String>?) = this
        override fun putInt(key: String, value: Int) = this
        override fun putLong(key: String, value: Long) = this
        override fun putFloat(key: String, value: Float) = this
        override fun clear() = this
        override fun commit(): Boolean {
            apply()
            return !diskFails
        }
        override fun apply() {
            removes.forEach { memory.remove(it) }
            memory.putAll(puts)
        }
    }
}

class SettingCommitTest {
    @Test
    fun `a saved setting holds the new value`() {
        val prefs = Prefs().apply { memory["k"] = false }
        assertTrue(SettingCommit.save(prefs, "k", true))
        assertEquals(true, prefs.memory["k"])
    }

    @Test
    fun `a failed write puts the old value back in memory`() {
        val prefs = Prefs(diskFails = true).apply { memory["k"] = false }
        assertFalse(SettingCommit.save(prefs, "k", true))
        assertEquals(false, prefs.memory["k"])
    }

    @Test
    fun `a failed first write leaves the setting unset, so its default still applies`() {
        val prefs = Prefs(diskFails = true)
        assertFalse(SettingCommit.save(prefs, "k", false))
        assertFalse(prefs.contains("k"))
    }
}

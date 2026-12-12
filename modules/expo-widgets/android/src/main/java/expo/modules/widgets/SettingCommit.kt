package expo.modules.widgets

import android.content.SharedPreferences

/** Saves a switch setting so that what is in memory always matches the file. */
object SettingCommit {
    // commit, not apply: callers redraw from the value straight away. A failed
    // commit still holds the new value in memory, so the old one is put back.
    fun save(prefs: SharedPreferences, key: String, value: Boolean): Boolean {
        val had = prefs.contains(key)
        val previous = prefs.getBoolean(key, false)
        if (prefs.edit().putBoolean(key, value).commit()) return true
        prefs.edit().apply { if (had) putBoolean(key, previous) else remove(key) }.commit()
        return false
    }
}

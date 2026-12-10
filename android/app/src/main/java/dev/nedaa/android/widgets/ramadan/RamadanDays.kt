package dev.nedaa.android.widgets.ramadan

import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SnapshotRamadan
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.importantdays.ImportantDaysDataService
import java.util.TimeZone

enum class Meal { SUHOOR, IFTAR }

/** A meal time, with how its row draws: [lit] when next, [past] when gone. */
data class MealTime(val meal: Meal, val prayer: PrayerData, val lit: Boolean = false, val past: Boolean = false)

internal object RamadanDays {

    /** Today's day of Ramadan, from 1, or null outside the app's Ramadan. */
    fun day(window: SnapshotRamadan, zone: TimeZone, now: Long): Int? {
        val day = 1 - ImportantDaysDataService.daysBetween(window.startISO, zone, now)
        return day.takeIf { it in 1..window.length }
    }

    /**
     * Inside Ramadan by the occasions alone: Ramadan's next date is a year away, so
     * Eid al-Fitr comes first. Only for a snapshot written before the Ramadan window.
     */
    fun inRamadan(occasions: List<Occasion>): Boolean {
        val ramadan = occasions.firstOrNull { it.id == Occasions.RAMADAN } ?: return false
        val eid = occasions.firstOrNull { it.id == Occasions.EID_AL_FITR } ?: return false
        return eid.days < ramadan.days
    }

    /** Suhoor before Fajr, iftar until Maghrib, then tomorrow's suhoor. */
    fun lead(now: Long, fajr: PrayerData?, maghrib: PrayerData?, tomorrowFajr: PrayerData?, lastDay: Boolean): MealTime? {
        if (fajr == null || maghrib == null) return null
        return when {
            now < fajr.time.time -> MealTime(Meal.SUHOOR, fajr)
            now < maghrib.time.time || lastDay || tomorrowFajr == null -> MealTime(Meal.IFTAR, maghrib)
            else -> MealTime(Meal.SUHOOR, tomorrowFajr)
        }
    }

    /** The suhoor and iftar rows, in that order, with the lead one lit. */
    fun rows(now: Long, lead: MealTime, fajr: PrayerData, maghrib: PrayerData): List<MealTime> {
        val suhoor = if (lead.meal == Meal.SUHOOR) lead.prayer else fajr
        return listOf(
            MealTime(Meal.SUHOOR, suhoor, lit = lead.meal == Meal.SUHOOR, past = now >= suhoor.time.time),
            MealTime(Meal.IFTAR, maghrib, lit = lead.meal == Meal.IFTAR, past = now >= maghrib.time.time),
        ).map { if (it.lit) it.copy(past = false) else it }
    }
}

package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeBoardsTest {

    private fun stack(text: String) = WakeTasks.normalize(WakeTasks.decode(text))

    @Test
    fun noStackShowsOnlyTheDismiss() {
        assertFalse(NativeBoards.runsShell(emptyList()))
    }

    @Test
    fun everyLoneTaskRunsTheShell() {
        for (board in WakeTasks.Board.entries) {
            assertTrue(board.id, NativeBoards.runsShell(stack("id=${board.id}")))
        }
    }

    // Only "none" stores no stack, so only it keeps the plain dismiss.
    @Test
    fun aStoredChallengeWithNoStackRunsTheShellUnlessItIsNone() {
        for (type in WakeTasks.CHALLENGE_TYPES) for (difficulty in WakeTasks.DIFFICULTIES) {
            val derived = WakeTasks.resolve(WakeTasks.Challenge(type, difficulty, 3), null)
            assertEquals("$type $difficulty", type != WakeTasks.CHALLENGE_NONE, NativeBoards.runsShell(derived))
        }
    }

    @Test
    fun twoOrMoreTasksRunTheShell() {
        assertTrue(NativeBoards.runsShell(stack("id=math;id=tap")))
        assertTrue(NativeBoards.runsShell(stack("id=dhikr;id=tap")))
        assertTrue(NativeBoards.runsShell(stack("id=pattern;id=prayers;id=dhikr")))
    }

    // The board column names a Kind; taskBoards.test.ts reads it as the JS component.
    @Test
    fun everyTaskRunsTheBoardTheSharedTableNames() {
        val rows = sharedTable("wake-task-boards.tsv")
        assertEquals(WakeTasks.Board.entries.map { it.id }, rows.map { it.first() })
        for ((id, _, _, board) in rows) {
            assertEquals(id, NativeBoards.Kind.valueOf(board.uppercase()), NativeBoards.kindOf(stack("id=$id").single()))
        }
    }

    // A dhikr challenge saved with no stack runs the word board.
    @Test
    fun aSavedDhikrChallengeRunsTheWordBoard() {
        for (difficulty in WakeTasks.DIFFICULTIES) {
            val derived = WakeTasks.resolve(WakeTasks.Challenge(WakeTasks.CHALLENGE_DHIKR, difficulty, 3), null)
            assertEquals(difficulty, NativeBoards.Kind.DHIKR, NativeBoards.kindOf(derived.single()))
        }
    }

    @Test
    fun prayersPatternAndDhikrAreHeadedByTheirTaskNames() {
        for (board in listOf(WakeTasks.Board.PRAYERS, WakeTasks.Board.PATTERN, WakeTasks.Board.DHIKR)) {
            val kind = NativeBoards.kindOf(stack("id=${board.id}").single())
            assertEquals(board.id, TaskBoards.nameOf(board), TaskBoards.headingOf(kind))
        }
    }

    @Test
    fun onlyPatternSaysTheShellsOpening() {
        for (kind in NativeBoards.Kind.entries) {
            assertEquals(kind.name, kind == NativeBoards.Kind.PATTERN, NativeBoards.saysOpening(kind))
        }
    }
}

package expo.modules.alarm

// Which native view runs each task, and which alarms run the task shell.
object NativeBoards {

    enum class Kind { TAP, MATH_CARDS, PRAYERS, PATTERN, DHIKR }

    // As JS TASK_BOARDS; wake-task-boards.tsv pins both.
    fun kindOf(task: WakeTasks.Task): Kind = when (task.board) {
        WakeTasks.Board.MATH -> Kind.MATH_CARDS
        WakeTasks.Board.PRAYERS -> Kind.PRAYERS
        WakeTasks.Board.PATTERN -> Kind.PATTERN
        WakeTasks.Board.DHIKR -> Kind.DHIKR
        WakeTasks.Board.TAP -> Kind.TAP
    }

    // As JS saysOpening: the board's status speaks the shell's step line.
    fun saysOpening(kind: Kind): Boolean = kind == Kind.PATTERN

    // As JS, any stack runs the shell; an alarm with no task has only its dismiss.
    fun runsShell(tasks: List<WakeTasks.Task>): Boolean = tasks.isNotEmpty()
}

package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

// Named in the same way as the API 31 and API 34 classes, which a JVM test cannot load.
private class ForegroundServiceStartNotAllowedException(message: String) : IllegalStateException(message)
private class MissingForegroundServiceTypeException(message: String) : IllegalStateException(message)

class AlarmEventTest {

    @Test
    fun aRefusedStartNamesTheServiceAndTheReason() {
        val line = AlarmEventLine.startRefused(
            RingKind.ALARM, ServiceStep.REQUEST, ForegroundServiceStartNotAllowedException("not allowed"),
        )
        assertEquals(EventLevel.ERROR, line.level)
        val head = line.format().lines().first()
        assertEquals(
            "alarm.start_refused service=alarm step=request reason=foreground_not_allowed " +
                "error.type=ForegroundServiceStartNotAllowedException error.message=\"not allowed\"",
            head,
        )
    }

    @Test
    fun theRefusalReasonFollowsTheExceptionClass() {
        assertEquals(StartRefusal.SECURITY, StartRefusal.of(SecurityException("x")))
        assertEquals(StartRefusal.ILLEGAL_STATE, StartRefusal.of(IllegalStateException("x")))
        assertEquals(StartRefusal.OTHER, StartRefusal.of(RuntimeException("x")))
    }

    // The same exception goes on after the line, so the ring is unchanged.
    @Test
    fun aRefusedStartIsLoggedAndRethrown() {
        val logged = mutableListOf<AlarmEventLine>()
        val refusal = SecurityException("denied")
        try {
            AlarmEventLine.loggingRefusal(RingKind.ATHAN, ServiceStep.REQUEST, logged::add) { throw refusal }
            fail("the refusal must reach the caller")
        } catch (e: SecurityException) {
            assertSame(refusal, e)
        }
        assertEquals(1, logged.size)
        assertTrue(logged[0].format().startsWith("alarm.start_refused service=athan step=request reason=security "))
    }

    // startForeground inside onStartCommand: each refusal the system raises there
    // is logged, then the same exception goes on, as with no logging.
    @Test
    fun aRefusedPromotionIsLoggedAndRethrown() {
        val refusals = listOf(
            ForegroundServiceStartNotAllowedException("not allowed") to StartRefusal.FOREGROUND_NOT_ALLOWED,
            SecurityException("FOREGROUND_SERVICE_MEDIA_PLAYBACK missing") to StartRefusal.SECURITY,
            MissingForegroundServiceTypeException("no type") to StartRefusal.ILLEGAL_STATE,
        )
        for ((refusal, reason) in refusals) {
            val logged = mutableListOf<AlarmEventLine>()
            try {
                AlarmEventLine.loggingRefusal(RingKind.ALARM, ServiceStep.FOREGROUND, logged::add) { throw refusal }
                fail("${refusal.javaClass.simpleName} must reach onStartCommand's caller")
            } catch (e: RuntimeException) {
                assertSame(refusal, e)
            }
            assertEquals(1, logged.size)
            assertTrue(
                logged[0].format(),
                logged[0].format().startsWith(
                    "alarm.start_refused service=alarm step=foreground reason=${reason.word} " +
                        "error.type=${refusal.javaClass.simpleName} ",
                ),
            )
        }
    }

    // The stop request is a service start too; a refusal keeps reaching the caller.
    @Test
    fun aRefusedStopIsLoggedAndRethrown() {
        val logged = mutableListOf<AlarmEventLine>()
        val refusal = IllegalStateException("Not allowed to start service Intent")
        try {
            AlarmEventLine.loggingRefusal(RingKind.ATHAN, ServiceStep.STOP, logged::add) { throw refusal }
            fail("the refusal must reach the caller")
        } catch (e: IllegalStateException) {
            assertSame(refusal, e)
        }
        assertTrue(logged.single().format().startsWith("alarm.start_refused service=athan step=stop reason=illegal_state "))
    }

    @Test
    fun aStartThatSucceedsLogsNothing() {
        val logged = mutableListOf<AlarmEventLine>()
        assertEquals(7, AlarmEventLine.loggingRefusal(RingKind.ALARM, ServiceStep.FOREGROUND, logged::add) { 7 })
        assertTrue(logged.isEmpty())
    }

    @Test
    fun aDroppedRequestNamesWhereAndWhatWasMissing() {
        val line = AlarmEventLine.requestDropped(RequestPlace.ATHAN_RECEIVER, RequestPart.SOUND_NAME)
        assertEquals(EventLevel.WARN, line.level)
        assertEquals("alarm.request_dropped where=athan_receiver missing=sound", line.format())
    }

    @Test
    fun theFirstMissingAthanPartIsNamed() {
        assertEquals(RequestPart.ATHAN_ID, RequestPart.firstMissingAthan(null, "fajr", "beep"))
        assertEquals(RequestPart.PRAYER_ID, RequestPart.firstMissingAthan("a", null, "beep"))
        assertEquals(RequestPart.SOUND_NAME, RequestPart.firstMissingAthan("a", "fajr", null))
        assertEquals(null, RequestPart.firstMissingAthan("a", "fajr", "beep"))
    }

    @Test
    fun aStopNamesWhoStoppedIt() {
        val line = AlarmEventLine.stopped(RingKind.ATHAN, StopBy.NOTIFICATION, ringing = true)
        assertEquals(EventLevel.INFO, line.level)
        assertEquals("alarm.stopped service=athan by=notification ringing=true", line.format())
    }

    @Test
    fun aStopReadsItsSenderBackFromTheIntentWord() {
        for (by in StopBy.values()) assertEquals(by, StopBy.fromWord(by.word))
        assertEquals(StopBy.UNKNOWN, StopBy.fromWord(null))
        assertEquals(StopBy.UNKNOWN, StopBy.fromWord("Riyadh"))
    }

    @Test
    fun aChallengeOutcomeNamesTheStop() {
        assertEquals(StopBy.SOLVED, StopBy.forOutcome(AlarmDatabase.OUTCOME_SOLVED))
        assertEquals(StopBy.STOPPED, StopBy.forOutcome(AlarmDatabase.OUTCOME_STOPPED))
        assertEquals(StopBy.ABANDONED, StopBy.forOutcome(AlarmDatabase.OUTCOME_ABANDONED))
        assertEquals(StopBy.UNKNOWN, StopBy.forOutcome("other"))
    }

    @Test
    fun destroyAndTaskRemovalSayWhetherItWasRinging() {
        assertEquals(
            "alarm.service_destroyed service=alarm ringing=false",
            AlarmEventLine.serviceDestroyed(RingKind.ALARM, ringing = false).format(),
        )
        val removed = AlarmEventLine.taskRemoved(RingKind.ALARM, ringing = true, rearmed = true)
        assertEquals(EventLevel.WARN, removed.level)
        assertEquals("alarm.task_removed service=alarm ringing=true rearmed=true", removed.format())
    }

    @Test
    fun aMissingSoundAndAPlayerErrorAreErrors() {
        val missing = AlarmEventLine.soundMissing(RingKind.ATHAN)
        assertEquals(EventLevel.ERROR, missing.level)
        assertEquals("alarm.sound_missing service=athan", missing.format())
        assertEquals(
            "alarm.player_error service=athan what=1 extra=-1004",
            AlarmEventLine.playerError(RingKind.ATHAN, what = 1, extra = -1004).format(),
        )
    }

    // Every log line that names a sound goes through SoundLabel; a played source is
    // named by its position. Read from the source, as the services cannot run here.
    @Test
    fun noLogLineInterpolatesASoundOrItsAddress() {
        val raw = Regex("""\$\{?(soundName|sound|uri)\b""")
        val logCall = Regex("""\b(log|d|i|w|e)\(""")
        for (file in listOf("AlarmAudioManager.kt", "AlarmService.kt", "AthanService.kt")) {
            val source = java.io.File("src/main/java/expo/modules/alarm/$file").readText()
            val leaks = source.lines().filter { logCall.containsMatchIn(it) && raw.containsMatchIn(it) }
            assertTrue("$file logs a raw sound: $leaks", leaks.isEmpty())
        }
    }

    // Each start, stop and foreground promotion in the ringing services runs inside
    // loggingRefusal, so no refusal skips the line.
    @Test
    fun everyServiceCallRunsInsideLoggingRefusal() {
        val call = Regex("""\b(startForeground|startForegroundService|startService)\(""")
        for (file in listOf("AlarmService.kt", "AthanService.kt")) {
            val lines = java.io.File("src/main/java/expo/modules/alarm/$file").readLines()
            val bare = lines.indices.filter { i ->
                call.containsMatchIn(lines[i]) &&
                    lines.subList(maxOf(0, i - 4), i + 1).none { it.contains("loggingRefusal(") }
            }.map { lines[it].trim() }
            assertTrue("$file calls the system outside loggingRefusal: $bare", bare.isEmpty())
        }
    }

    // A custom sound is a content address; only a bundled resource name is shown.
    @Test
    fun aSoundLabelHidesACustomSoundAddress() {
        assertEquals("beep", SoundLabel.of("beep"))
        assertEquals("custom", SoundLabel.of("/data/user/0/sounds/my athan.mp3"))
        assertEquals("custom", SoundLabel.of(""))
        assertEquals("custom", SoundLabel.of("content://media/external/audio/media/42"))
        assertEquals("custom", SoundLabel.of("file:///data/user/0/x/my mum.mp3"))
    }
}

class NativeCauseTest {

    // Incident 8: JS got only the message of a native NPE inside a wrapper.
    @Test
    fun theWholeCauseChainIsKept() {
        val root = NullPointerException("value was null")
        val wrapped = IllegalArgumentException("conversion failed", RuntimeException("record", root))
        val text = NativeCause.describe("error", wrapped)
        val head = text.lines().first()
        assertTrue(head.contains("error.type=IllegalArgumentException error.message=\"conversion failed\""))
        assertTrue(head.contains("cause.type=RuntimeException cause.message=\"record\""))
        assertTrue(head.contains("cause2.type=NullPointerException cause2.message=\"value was null\""))
    }

    // The frames are the root cause's, where it was thrown.
    @Test
    fun framesComeFromTheRootCause() {
        val root = NullPointerException("x")
        root.stackTrace = arrayOf(StackTraceElement("expo.modules.kotlin.records.RecordConverter", "convert", "RecordConverter.kt", 42))
        val text = NativeCause.describe("error", RuntimeException("outer", root))
        assertEquals("  at RecordConverter.convert:42", text.lines()[1])
    }

    // a -> b -> a: each error is written once, so the cycle is not walked again.
    @Test
    fun aCauseLoopIsWrittenOnce() {
        val a = RuntimeException("a")
        val b = RuntimeException("b", a)
        a.initCause(b)
        val head = NativeCause.describe("error", a).lines().first()
        assertEquals(
            "error.type=RuntimeException error.message=\"a\" cause.type=RuntimeException cause.message=\"b\"",
            head,
        )
    }

    @Test
    fun hostileMessagesLoseAddressesPathsAndDigits() {
        val hostile = mapOf(
            "Unable to open content://media/external/audio/media/42 for Riyadh" to listOf("content", "media/42", "riyadh"),
            "open failed: /data/user/0/dev.nedaa.android/files/my mum fajr.mp3" to listOf("/data", "nedaa.android", "mum", "fajr"),
            "https://api.example.com/v1/times?lat=21.4225" to listOf("https", "example.com", "4225"),
            "at 21.4225,39.8262" to listOf("4225", "8262"),
            "٢١٫٤٢٢٥" to listOf("٤٢٢٥"),
            // A path may open after a quote, a backtick or `>`.
            // The three quoted rows are logEvent.privacy.test.ts's, so both cleaners pin them.
            "File '/var/mobile/Library/custom sounds/my mum.caf' does not exist" to listOf("/var/mobile", "custom", "sounds", "mum"),
            "open \"/data/user/0/dev.nedaa/files/a.txt\"" to listOf("/data/user", "nedaa", "a.txt"),
            "read `~/Documents/my mum.txt` failed" to listOf("documents", "mum"),
            "open failed: \"/data/user/0/dev.nedaa.android/files/my mum.mp3\"" to listOf("/data", "nedaa.android", "mum"),
            "setDataSource failed ->/storage/emulated/0/Download/Fajr Makkah.mp3" to listOf("storage", "download", "fajr", "makkah"),
        )
        for ((message, leaks) in hostile) {
            val text = NativeCause.describe("error", RuntimeException(message)).lowercase()
            for (leak in leaks) assertFalse("$leak leaked from: $text", text.contains(leak.lowercase()))
        }
    }

    @Test
    fun aMessageCannotCloseItsQuotesOrBreakTheLine() {
        val text = NativeCause.describe("error", RuntimeException("a \"quoted\"\nsecond line"))
        assertEquals("error.type=RuntimeException error.message=\"a 'quoted' second line\"", text.lines().first())
    }

    @Test
    fun anErrorWithNoMessageSaysSo() {
        assertEquals(
            "error.type=NullPointerException error.message=\"\"",
            NativeCause.describe("error", NullPointerException().apply { stackTrace = emptyArray() }),
        )
    }
}

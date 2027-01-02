import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";

const SRC = join(__dirname, "..");

/** Every source file under src/, tests excluded. */
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

// A value two screens show must look and move alike, so it has one renderer:
// each row names what marks a file showing it, the renderer it must use, and
// the renderer's own file, which defines it rather than draws with it.
// `within` limits a row to the files it matches, such as the .tsx that draw.
type Source = { path: string; text: string };

type Rule = {
  concept: string;
  shows: RegExp;
  drawsWith: RegExp;
  home?: string;
  within?: RegExp;
  /** Sources the row covers that show the value without its renderer. */
  fails?: Source | readonly Source[];
  /** Files that read the value for their own use, not to show it again. */
  readers?: readonly string[];
  /** What no file but the home may hold, readers included. */
  never?: RegExp;
};

const ONE_RENDERER: readonly Rule[] = [
  { concept: "a prayer's count figure", shows: /\bformatCount\(/, drawsWith: /<Countdown\b/ },
  // Today's cards and the prayer's sheet draw a prayer's time alike, and so does
  // a row of prayers, through its cell.
  {
    concept: "a prayer's time as a figure and its AM/PM mark",
    shows: /\busePrayerCardText\(/,
    within: /^(app|components)\//,
    drawsWith: /<(ClockFigure|PrayerTimeCell)\b/,
    home: "components/today/ClockFigure.tsx",
    fails: {
      path: "components/today/Fixture.tsx",
      text: "const { figure } = usePrayerCardText()(card, day);",
    },
  },
  // Today's hero and the prayer's sheet caption the count alike.
  {
    concept: "the caption under a prayer's count",
    shows: /"today\.focus\.(until|since)(Athan)?"|<PrayerCount\b/,
    within: /^(app|components)\//,
    drawsWith: /<PrayerCount\b/,
    home: "components/today/PrayerCount.tsx",
    never: /"today\.focus\.(until|since)(Athan)?"/,
  },
  // More and the Settings root both show which alarms are on.
  {
    concept: "the alarms that are on",
    shows: /\buseAlarmStatus\b|tools\.alarm\.statusOff/,
    drawsWith: /\buseAlarmStatus\(/,
    home: "hooks/useAlarmStatus.ts",
  },
  // Tools, Settings, the prayer sheet and the alarm screen say if it reads On.
  {
    concept: "whether an alarm reads On",
    shows: /\buseAlarmOn\b|\.enabled\s*&&\s*\w*[vV]erified|[vV]erified\w*\s*&&\s*[\w.]*\.enabled\b/,
    drawsWith: /\buseAlarmOn\(/,
    home: "hooks/useAlarmOn.ts",
  },
  // The add sheet's choices and every batch row name a Ramadan.
  {
    concept: "a Ramadan's name",
    shows: /\buseRamadanName\b|qada\.ramadanOf/,
    drawsWith: /\buseRamadanName\(/,
    home: "hooks/useRamadanName.ts",
  },
  // The switch and the Settings › Alarms city gate both ask if one is armed.
  {
    concept: "whether a real alarm is armed",
    shows: /\buseAlarmArmed\b|!\s*\w+\.isPreview\b/,
    within: /^(app|components|hooks)\//,
    // Its home also gives the next ring still to come, through the same filter.
    drawsWith: /\buseAlarm(Armed|NextRing)\(/,
    home: "hooks/useAlarmArmed.ts",
  },
  // The Hijri screen and the Calculation screen both read the day offset.
  {
    concept: "a Hijri day offset",
    shows: /\bhijriAdjustmentLabel\b|settings\.hijri\.date\.adjustments\./,
    drawsWith: /\bhijriAdjustmentLabel\(/,
    home: "utils/hijriAdjustment.ts",
  },
  // The day detail and the converter both write a Hijri date out in full.
  {
    concept: "a written Hijri date",
    shows:
      /\.(dayTitle|dateTitle|hijriDate)\(|"(hijriCalendar\.dayTitle|hijriConverter\.dateLine)"/,
    // The hook alone writes the date: a file that names either key does not.
    drawsWith:
      /^(?![\s\S]*"(hijriCalendar\.dayTitle|hijriConverter\.dateLine)")[\s\S]*\buseHijriCalendarText\(/,
    home: "hooks/useHijriCalendarText.ts",
    within: /^(app|components)\//,
    fails: [
      { path: "components/hijri/Fixture.tsx", text: "text.dateTitle(date, shown, year)" },
      { path: "app/fixture.tsx", text: 't("hijriCalendar.dayTitle", { day, month })' },
      { path: "components/hijri/Line.tsx", text: 't("hijriConverter.dateLine", { day })' },
      {
        path: "app/fixture-beside.tsx",
        text: 'const text = useHijriCalendarText(); t("hijriConverter.dateLine", { day });',
      },
    ],
  },
  // Today's header, the Hijri hero and Calculation all write today's dates.
  {
    concept: "today's Hijri and Gregorian dates",
    shows: /\btoday\.gregorianDate\b|\buseTodayDates\b/,
    drawsWith: /\buseTodayDates\(/,
    home: "hooks/useTodayDates.ts",
  },
  // The launch announcement and the About list both draw What's New entries.
  {
    concept: "a What's New entry",
    shows: /\buseWhatsNew\(\)|import[^;]*\bWhatsNewEntry\b[^;]*from/,
    drawsWith: /<ReleaseNoteCard\b|<ReleaseNotesList\b/,
    home: "components/whats-new/ReleaseNoteCard.tsx",
    // The prompt host waits for the sheet and shows no entry.
    readers: ["components/feedback-prompts/FeedbackPromptHost.tsx"],
  },
  // Preferences and Privacy both list what the usage stats count.
  {
    concept: "what the usage stats count",
    shows: /\buseUsageCounts\b|<UsageCounts\b|settings\.usageCounts\./,
    within: /^(app|components)\//,
    drawsWith: /<UsageCounts\b/,
    home: "components/settings/UsageCounts.tsx",
    never: /\buseUsageCounts\b|settings\.usageCounts\./,
    fails: {
      path: "app/settings/fixture.tsx",
      text: 'const { items } = useUsageCounts(); items.join("\\n");',
    },
  },
  // The About card and the release notes both mark the installed version.
  {
    concept: "the installed version",
    shows: /\bappVersion\(\)/,
    within: /\.tsx$/,
    drawsWith: /<VersionPill\b/,
    home: "components/whats-new/VersionPill.tsx",
  },
  // About and the Settings root end with the same version and build line.
  {
    concept: "the version and build line",
    shows: /<(Debug)?VersionLine\b|\bappVersionLabel\(\)|\bAPP_NAME_LATIN\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<(Debug)?VersionLine\b/,
    home: "components/about/VersionLine.tsx",
  },
  // The image reader's pages and the engine's pages head a page alike.
  {
    concept: "the running page head",
    shows: /\bjuzNameLigature\(|<PageHeader\b/,
    within: /\.tsx$/,
    drawsWith: /<PageHeader\b/,
    home: "components/quran/PageHeader.tsx",
    never: /\bjuzNameLigature\(/,
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: "<Text>{juzNameLigature(juz)}</Text>",
    },
  },
  // The page's foot and Hide ayahs' pill number a page alike.
  {
    concept: "a mushaf page's number",
    shows: /"a11y\.quran\.page"|<PageNumber\b/,
    within: /\.tsx$/,
    drawsWith: /<PageNumber\b/,
    home: "components/quran/PageNumber.tsx",
    never: /"a11y\.quran\.page"/,
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: '<Text accessibilityLabel={t("a11y.quran.page", { page })}>{page}</Text>',
    },
  },
  // Every page that shows a bookmark's ribbon tab draws it alike.
  {
    concept: "a bookmark's ribbon tab on a page",
    shows: /\bbookmarkTab(Place|Path)\(|<BookmarkRibbonTab\b/,
    within: /\.tsx$/,
    drawsWith: /<BookmarkRibbonTab\b/,
    home: "components/quran/BookmarkRibbonTab.tsx",
    never: /\bbookmarkTabPath\(/,
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: "<Path d={bookmarkTabPath(bookmarkTabPlace(at))} />",
    },
  },
  // The engine page draws the similar-verse dot with the shared renderer. The
  // old reader's QuranPage and TextPage draw their own until that reader goes.
  {
    concept: "a similar-verse dot over an ayah mark on the engine page",
    shows: /\buseEngineMutashabihat\(|\bMUTASHABIHAT_DOT\b/,
    within: /^components\/quran\/engine\/.*\.tsx$/,
    drawsWith: /<MutashabihatDot\b/,
    home: "components/quran/MutashabihatDot.tsx",
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: "const similar = useEngineMutashabihat(page);",
    },
  },
  // A slider jump and a similar ayah's Go to offer the way back with one pill.
  {
    concept: "the engine reader's way back to a place it left",
    shows: /"quran\.goto\.back(ToRecitation|ToAyah)?"/,
    within: /^components\/quran\/engine\/.*\.tsx$/,
    drawsWith: /<ReturnPill\b/,
    home: "components/quran/engine/chrome/ReturnPill.tsx",
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: '<Pressable onPress={goBack}><Text>{t("quran.goto.back", { page })}</Text></Pressable>',
    },
  },
  // Both readers' ayah sheets copy and share an ayah as the same plain text.
  {
    concept: "an ayah as plain text to copy or share",
    shows: /\bayahShareText\(|\$\{[\w.]*text\}\\n\$\{surahName\}/,
    drawsWith: /\bayahShareText\(/,
    home: "utils/ayahShare.ts",
    never: /\$\{[\w.]*text\}\\n\$\{surahName\}/,
    fails: {
      path: "components/quran/Fixture.tsx",
      text: "Clipboard.setStringAsync(`${data.text}\\n${surahName} ${ayahRef}`);",
    },
  },
  // The first-open card and the settings row show the engine page size alike.
  {
    concept: "the engine page size",
    shows: /"quran\.engine\.pageSize\.(whole|larger)"|<EnginePageSizeControl\b/,
    within: /\.tsx$/,
    drawsWith: /<EnginePageSizeControl\b/,
    home: "components/quran/engine/EnginePageSizeControl.tsx",
    never: /"quran\.engine\.pageSize\.(whole|larger)"/,
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: 'const label = t("quran.engine.pageSize.whole");',
    },
  },
  // The page sky and the Appearance previews paint one scene the same way.
  {
    concept: "the app's sky",
    shows: /\bsky(Scene|SceneFor|SwatchFor|BackgroundImage)\(/,
    within: /\.tsx$/,
    drawsWith: /<SkyPaint\b|<SkySwatch\b/,
    home: "components/ui/sky-background/SkyPaint.tsx",
  },
  // Today, More, the Settings root and the Language hero all name the place.
  {
    concept: "the user's place",
    shows: /\blocalizedLocation\b|\busePlace\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\busePlace\(/,
    home: "hooks/usePlace.ts",
    // Watches the names to redraw the widgets; it draws none itself.
    readers: ["hooks/usePlaceNameRefresh.ts"],
    // A chosen city named from the list alone misses the server's name for it.
    never: /\bresolveLocalizedName\(manualLocation\./,
    fails: {
      path: "app/(tabs)/compass.tsx",
      text: "resolveLocalizedName(manualLocation.name, manualLocation.names, language)",
    },
  },
  // Today's focus block and the Language hero name the same prayer.
  {
    concept: "the focus prayer's name",
    shows: /\buseCountdownTimer\(|\buseFocusPrayer\(|today\.focus\.(next|current)/,
    drawsWith: /\buseFocusPrayer\(/,
    home: "hooks/useFocusPrayer.ts",
  },
  // The mini player and a landing row both write where playback is.
  {
    concept: "a playback position or length",
    shows: /"quran\.listen\.rowState\.(playing|playbackPaused)"|\bformatPlaybackTime\b/,
    within: /\.tsx$/,
    drawsWith: /\bformatPlaybackTime\(/,
    home: "utils/playbackTime.ts",
    fails: {
      path: "components/quran/listen/Fixture.tsx",
      text: 't("quran.listen.rowState.playing", { position, duration })',
    },
  },
  // The Listen rows and the Downloads rows both say where a transfer stands.
  {
    concept: "a surah's download state line",
    shows: /\bdownloadStateLine\(/,
    within: /\.tsx$/,
    drawsWith: /<DownloadStateLine\b/,
    home: "components/quran/listen/DownloadStateLine.tsx",
    fails: {
      path: "components/quran/listen/Fixture.tsx",
      text: "const transfer = downloadStateLine(t, state, fraction);",
    },
  },
  // Every screen with a player shows the one bar and sheet, Quran or Athkar:
  // through the player's views, never its time or speed read from a store.
  {
    concept: "the audio player",
    shows: new RegExp(
      [
        String.raw`\buse(Quran|Athkar|Audio)PlayerView\(|<AudioPlayer(Bar|Sheet)?\b`,
        // A selector, typed or not, or a read straight from the state.
        String.raw`\buse(QuranAudio|AthkarAudio)Store(\(\(\w+(: [\w.<>\[\]]+)?\) => \w+|\.getState\(\))\.(position|duration|positionUpdatedAt|playError|fromDevice|playbackRate)\b`,
        String.raw`\{[^}]*\b(position|duration|playbackRate)\b[^}]*\}\s*=\s*use(QuranAudio|AthkarAudio)Store\(\)`,
      ].join("|")
    ),
    within: /^(app|components)\//,
    drawsWith: /<AudioPlayer\b/,
    // Only the player's home mounts its bar and sheet.
    never: /<AudioPlayer(Bar|Sheet)\b/,
    home: "components/audio/AudioPlayer.tsx",
    // Listen's surah list fills the playing row with its time.
    readers: ["app/quran-listen/index.tsx"],
    fails: [
      {
        path: "app/quran-listen/Fixture.tsx",
        text: "const view = useQuranPlayerView(); <AudioPlayerBar view={view} />",
      },
      {
        path: "components/quran/listen/Fixture.tsx",
        text: "const position = useQuranAudioStore((s) => s.position); <SeekBar at={position} />",
      },
      {
        path: "components/athkar/Fixture.tsx",
        text: "const rate = useAthkarAudioStore((s) => s.playbackRate); <Text>{rate}</Text>",
      },
      {
        path: "components/athkar/Whole.tsx",
        text: "const { duration, position } = useAthkarAudioStore();",
      },
      {
        path: "app/(tabs)/Fixture.tsx",
        text: "<AudioPlayer /> <AudioPlayerBar view={view} onOpen={open} />",
      },
      {
        path: "components/quran/listen/Read.tsx",
        text: "const at = useQuranAudioStore.getState().position;",
      },
      {
        path: "components/athkar/Typed.tsx",
        text: "const rate = useAthkarAudioStore((s: AthkarAudioState) => s.playbackRate);",
      },
      {
        path: "app/quran-listen/index.tsx",
        text: "useQuranAudioStore((s) => s.position); <AudioPlayer /> <AudioPlayerBar view={view} />",
      },
    ],
  },
  {
    concept: "the full audio player's controls and setting pages",
    shows: /\bAUDIO_SHEET_PAGE\b|<PlayerPanel\b/,
    within: /^(app|components)\//,
    drawsWith: /<PlayerPanel\b/,
    home: "components/audio/PlayerPanel.tsx",
    fails: {
      path: "components/audio/Fixture.tsx",
      text: "setPage(AUDIO_SHEET_PAGE.OPTIONS);",
    },
  },
  // The bar and the sheet both say whether the audio plays, waits or failed.
  {
    concept: "the audio player's status line",
    shows:
      /"audioPlayer\.(paused|pausedOnly|preparing|couldNotPlay|output\.playingOn)"|<AudioStatusLine\b/,
    drawsWith: /<AudioStatusLine\b/,
    home: "components/audio/AudioPlayerParts.tsx",
    fails: {
      path: "components/audio/Fixture.tsx",
      text: 't("audioPlayer.paused", { line: view.line })',
    },
  },
  // The sheet, the bar and Listen's list all say what the timer will do.
  {
    concept: "the playback timer",
    shows:
      /"audioPlayer\.timer\.(left|stopsAt|stopsTomorrow|stopsSurahEnd|stopsAthkarEnd|pending|minutes|athkarEnd|surahEnd|none)"|"quran\.listen\.timer\.(endOfSurah|hoursMinutes)"|\busePlaybackTimerStore(\(|\.getState\(\))|\buseTimerWords\(|<Timer(Control|Line|Page)\b|\buseTimerLabel\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /<Timer(Control|Line|Page)\b|\buseTimerLabel\(/,
    // Its home alone reads the timer and words it.
    never:
      /"audioPlayer\.timer\.(left|stopsAt|stopsTomorrow|stopsSurahEnd|stopsAthkarEnd|pending|minutes|athkarEnd|surahEnd|none)"|"quran\.listen\.timer\.(endOfSurah|hoursMinutes)"|\busePlaybackTimerStore(\(|\.getState\(\))|\buseTimerWords\(/,
    home: "components/audio/PlaybackTimer.tsx",
    fails: [
      {
        path: "app/quran-listen/Fixture.tsx",
        text: "const timer = usePlaybackTimerStore((s) => s.timer);",
      },
      {
        path: "components/audio/Fixture.tsx",
        text: '<TimerLine item={item} /> t("audioPlayer.timer.left", { count })',
      },
      {
        path: "components/audio/Fixture.tsx",
        text: "const label = useTimerLabel(item); usePlaybackTimerStore.getState().cancel();",
      },
    ],
  },
  // The options row and the status line name the same output.
  {
    concept: "where the sound plays",
    shows:
      /"audioPlayer\.output\.thisDevice"|\baudioEngine\.(outputs|onOutputs)\b|\buseAudioOutput\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\buseAudioOutput\(/,
    // The hook alone reads the engine's outputs and names this device.
    never: /"audioPlayer\.output\.thisDevice"|\baudioEngine\.(outputs|onOutputs)\b/,
    home: "hooks/useAudioOutput.ts",
    fails: [
      { path: "components/audio/Fixture.tsx", text: "const [first] = audioEngine.outputs();" },
      {
        path: "components/audio/Mixed.tsx",
        text: "const output = useAudioOutput(); const [first] = audioEngine.outputs();",
      },
    ],
  },
  // The prayer sheet, Other Times and the reminder screens offer one way to allow alerts.
  {
    concept: "the way to allow notifications",
    shows:
      /"alerts\.permission\.allow"|"notification\.permission\.openSettings"|\buseNotificationAccess\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\buseNotificationAccess\(/,
    // The hook alone words the action and picks the prompt or the phone's settings.
    never: /"alerts\.permission\.allow"|"notification\.permission\.openSettings"/,
    home: "hooks/useNotificationAccess.ts",
    fails: {
      path: "components/settings/Fixture.tsx",
      text: 'const label = t("alerts.permission.allow");',
    },
  },
  // Today and the reminder screens say alike that alerts can't arrive.
  {
    concept: "the note that notifications are not allowed",
    shows: /"today\.notice\.notifications\.(denied|notAsked)"/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<NotificationAccessCallout\b/,
    home: "components/NotificationAccessCallout.tsx",
    fails: {
      path: "components/today/Fixture.tsx",
      text: '<Callout body={t("today.notice.notifications.denied")} />',
    },
  },
  // The options row and the speed list write a speed alike.
  {
    concept: "a playback speed",
    shows:
      /"audioPlayer\.speed\.(value|rate\.\w+)"|\bAUDIO_RATE_WORD\b|\b(formatPlaybackSpeed|playbackSpeedValue|playbackSpeedWord)\(/,
    within: /^(app|components|hooks|utils)\//,
    drawsWith: /\b(formatPlaybackSpeed|playbackSpeedValue|playbackSpeedWord)\(/,
    // Only the helpers write a speed from its keys.
    never: /"audioPlayer\.speed\.(value|rate\.\w+)"|\bAUDIO_RATE_WORD\b/,
    home: "utils/playbackSpeed.ts",
    fails: [
      { path: "components/audio/Fixture.tsx", text: 't("audioPlayer.speed.value", { rate })' },
      {
        path: "components/audio/Mixed.tsx",
        text: 'formatPlaybackSpeed(rate, t); t("audioPlayer.speed.value", { rate })',
      },
      { path: "hooks/Mixed.ts", text: "playbackSpeedWord(rate, t); t(AUDIO_RATE_WORD[rate])" },
    ],
  },
  // The rite-complete view and the guide's home both say when the rest began.
  {
    concept: "when an Umrah rest began",
    shows: /"umrah\.rest\.began"|<UmrahRestBegan\b|\buseRestBegan\(/,
    within: /\.tsx$/,
    // The component draws the line; the hook alone only speaks it.
    drawsWith: /^(?![\s\S]*"umrah\.rest\.began")[\s\S]*<UmrahRestBegan\b/,
    home: "components/umrah/UmrahRiteTime.tsx",
    fails: [
      { path: "components/umrah/Fixture.tsx", text: 't("umrah.rest.began", { time: time.shown })' },
      {
        path: "components/umrah/Own.tsx",
        text: "const began = useRestBegan()(at); <Text>{began.shown}</Text>",
      },
      {
        path: "components/umrah/Beside.tsx",
        text: '<UmrahRestBegan at={at} /> t("umrah.rest.began", { time })',
      },
    ],
  },
  // The counter and the guide's home both say which Sa'i lap is under way.
  {
    concept: "the Sa'i lap under way",
    shows: /"(umrah\.count\.lapOf|a11y\.umrah\.count\.saiLap)"|<UmrahSaiLap\b|\buseSaiLapSpoken\(/,
    within: /\.tsx$/,
    // The component draws the lap; the hook alone only speaks it.
    drawsWith:
      /^(?![\s\S]*"(umrah\.count\.lapOf|a11y\.umrah\.count\.saiLap)")[\s\S]*<UmrahSaiLap\b/,
    home: "components/umrah/UmrahSaiLap.tsx",
    fails: [
      { path: "components/umrah/Fixture.tsx", text: 't("umrah.count.lapOf", { number, total })' },
      {
        path: "components/umrah/Own.tsx",
        text: "const spoken = useSaiLapSpoken()(3); <Text>{spoken}</Text>",
      },
      {
        path: "components/umrah/Beside.tsx",
        text: '<UmrahSaiLap lap={lap} /> t("a11y.umrah.count.saiLap", { ordinal })',
      },
    ],
  },
  // The rite-complete view and the end-time sheet both show a rite's time.
  {
    concept: "an Umrah rite's time",
    shows: /"umrah\.(riteDone\.took|timeRange)"|<UmrahRiteTime\b|\buse(RiteTook|TimeRange)\(/,
    within: /\.tsx$/,
    // The component draws the time; the hooks alone only speak it.
    drawsWith: /^(?![\s\S]*"umrah\.(riteDone\.took|timeRange)")[\s\S]*<UmrahRiteTime\b/,
    home: "components/umrah/UmrahRiteTime.tsx",
    fails: [
      {
        path: "components/umrah/Fixture.tsx",
        text: 't("umrah.riteDone.took", { rite, duration })',
      },
      {
        path: "components/umrah/Own.tsx",
        text: "const took = useRiteTook()(rite, minutes); <Text>{took.shown}</Text>",
      },
      {
        path: "components/umrah/Beside.tsx",
        text: '<UmrahRiteTime rite={rite} span={span} /> t("umrah.timeRange", { start, end })',
      },
    ],
  },
  // The rite-complete view and the guide's home both title a finished rite.
  {
    concept: "a finished Umrah rite's title",
    shows: /"umrah\.riteDone\.(title|ihramTitle|ihramTitleWoman)"|\buseRiteDoneTitle\(/,
    within: /\.tsx$/,
    // Only the hook picks the gendered title after Ihram.
    drawsWith:
      /^(?![\s\S]*"umrah\.riteDone\.(title|ihramTitle|ihramTitleWoman)")[\s\S]*\buseRiteDoneTitle\(/,
    home: "hooks/useRiteDoneTitle.ts",
    fails: [
      {
        path: "components/umrah/Fixture.tsx",
        text: 't("umrah.riteDone.title", { rite: t(stage.titleKey) })',
      },
      {
        path: "components/umrah/Beside.tsx",
        text: 'const done = useRiteDoneTitle(); t("umrah.riteDone.ihramTitle")',
      },
    ],
  },
  // The rite-complete view, the home card and the home bar name the rite ahead.
  {
    concept: "the rite ahead of a finished Umrah rite",
    shows: /"umrah\.(riteDone\.(start|rest)|rest\.title|nextStage)"|\buseNextRiteText\(/,
    // The step's Next button is worded by nextLabelKey, not this view.
    within: /^(app|components)\/(?!umrah\/step\.tsx$).*\.tsx$/,
    drawsWith:
      /^(?![\s\S]*"umrah\.(riteDone\.(start|rest)|rest\.title|nextStage)")[\s\S]*\buseNextRiteText\(/,
    home: "hooks/useNextRiteText.ts",
    fails: [
      {
        path: "app/umrah/Fixture.tsx",
        text: 't("umrah.riteDone.start", { rite: t(next.titleKey) })',
      },
      {
        path: "components/umrah/Beside.tsx",
        text: 'const ahead = useNextRiteText(); t("umrah.rest.title", { rite })',
      },
    ],
  },
  // Both ayah sheets set, take off and move a ribbon through one handler.
  {
    concept: "the bookmark ribbons an ayah sheet offers",
    shows: /"quran\.bookmark\.moveConfirm"|<BookmarkPanel\b|<BookmarkRibbons\b/,
    within: /\.tsx$/,
    drawsWith: /<BookmarkRibbons\b/,
    home: "components/quran/engine/sheet/BookmarkRibbons.tsx",
    never: /"quran\.bookmark\.moveConfirm"/,
    fails: [
      {
        path: "components/quran/engine/Fixture.tsx",
        text: 'const ask = t("quran.bookmark.moveConfirm", { surah, ayah });',
      },
      {
        path: "components/quran/sheets/Fixture.tsx",
        text: "<BookmarkPanel ink={ink} bookmarks={marks} target={target} onPick={pick} />",
      },
    ],
  },
  // Both ayah sheets offer a highlight colour as one chip.
  {
    concept: "a highlight colour an ayah sheet offers",
    shows: /HIGHLIGHT_COLORS\[\w+\]\.solid/,
    within: /^components\/quran\/(sheets|engine)\/.*\.tsx$/,
    // The import, so a local swatch named Chip still fails.
    drawsWith: /import Chip from "@\/components\/quran\/sheets\/Chip"/,
    home: "components/quran/sheets/Chip.tsx",
    fails: [
      {
        path: "components/quran/engine/sheet/Fixture.tsx",
        text: "<View style={{ backgroundColor: HIGHLIGHT_COLORS[c].solid }} />",
      },
      {
        path: "components/quran/engine/sheet/LocalChip.tsx",
        text: "const Chip = () => null; <Chip color={HIGHLIGHT_COLORS[c].solid} />",
      },
    ],
  },
  // The ribbon panel and the bookmarks list draw a ribbon with one glyph.
  {
    concept: "a bookmark ribbon to pick",
    shows: /"quran\.bookmark\.(freeRibbon|ribbonAt)"/,
    within: /\.tsx$/,
    drawsWith: /<RibbonGlyph\b/,
    home: "components/quran/RibbonGlyph.tsx",
    fails: {
      path: "components/quran/Fixture.tsx",
      text: 'const label = t("quran.bookmark.freeRibbon"); <View style={ribbon} />',
    },
  },
  // The tab bar and the opening-tab choice offer the same tabs, named alike.
  {
    concept: "the bar's tabs",
    shows: /\bTabBarItem\b|\bsetOpeningTab\b/,
    within: /\.tsx$/,
    drawsWith: /\buseBarTabs\(/,
    home: "components/ui/tab-bar-item/index.tsx",
  },
  // The bar and the opening-tab choice draw a tab's glyph from one map.
  {
    concept: "a bar tab's glyph",
    shows: /\bSubhaGlyph\b|\btabIcon\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /\buseBarTabs\(/,
    home: "components/ui/icon/SubhaGlyph.tsx",
    never: /\bSubhaGlyph\b/,
    fails: [
      { path: "components/athkar/Fixture.tsx", text: '<Icon as={SubhaGlyph} size="xl" />' },
      { path: "app/Fixture.tsx", text: "<Icon as={tabIcon(name)} />" },
      {
        path: "app/Mixed.tsx",
        text: 'const tabs = useBarTabs();\n<Icon as={SubhaGlyph} size="xl" />',
      },
    ],
  },
  // The Text size preview and onboarding set text at a preset not yet chosen.
  {
    concept: "text at a preset other than the app's",
    shows: /\bTEXT_SIZE_MULTIPLIERS\[/,
    within: /\.tsx$/,
    drawsWith: /<TextScaleContext\b/,
  },
  // Settings and onboarding derive the method in effect from the same reads.
  {
    concept: "the calculation choices",
    shows: /\bresolvedMethod\(|\buseCalculationChoices\(/,
    within: /^(app|components)\//,
    drawsWith: /\buseCalculationChoices\(/,
    home: "components/calculation/useCalculationChoices.ts",
  },
  // The theme's app icon has one drawing.
  {
    concept: "the app icon",
    shows: /<BrandIcon\b|assets\/images\/icon\.png/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<BrandIcon\b/,
    home: "components/ui/brand-icon/index.tsx",
  },
  // The splash, onboarding and the shared verse images draw the icon's mark alike.
  {
    concept: "the app's mark",
    shows: /\bBRAND_MARK\b|<BrandMark\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<BrandMark\b/,
    home: "components/ui/brand-mark/index.tsx",
    fails: {
      path: "components/splash/SplashMark.tsx",
      text: "const { canvas, offset, scale, path } = BRAND_MARK;",
    },
  },
  // Screen headers and the wake-up task lead back with the same link.
  {
    concept: "a back link to the previous place",
    shows: /\ba11y\.backTo\b/,
    drawsWith: /<BackLink\b/,
    home: "components/ui/screen-header/back-link.tsx",
  },
  // Settings and onboarding offer the same languages, chosen the same way.
  {
    concept: "the language list",
    shows: /\bLANGUAGE_ORDER\b|<LanguageChoices\b/,
    within: /\.tsx$/,
    drawsWith: /<LanguageChoices\b/,
    home: "components/settings/LanguageChoices.tsx",
  },
  // Settings and onboarding offer the same appearance modes, each with its sky.
  {
    concept: "the appearance modes",
    shows: /\bAPPEARANCE_ORDER\b|<AppearanceChoices\b/,
    within: /\.tsx$/,
    drawsWith: /<AppearanceChoices\b/,
    home: "components/settings/AppearanceChoices.tsx",
  },
  // Preferences and the Appearance step offer the same Today style choice.
  {
    concept: "the Today style choice",
    shows: /todayStyle\.options\b|<TodayStyleChoices\b/,
    within: /\.tsx$/,
    drawsWith: /<TodayStyleChoices\b/,
    home: "components/settings/TodayStyleChoices.tsx",
  },
  // The location step, the prime and the fetch all open the same city picker.
  {
    concept: "the in-step city picker",
    shows: /<StepCityPicker\b|from "@\/components\/location\/(CityPicker|CoordinateEntry)"/,
    within: /^components\/onboarding\//,
    drawsWith: /<StepCityPicker\b/,
    home: "components/onboarding/flow/CityChoice.tsx",
  },
  // Today, its previews and onboarding's times step show the day alike.
  {
    concept: "the day's prayer cards",
    shows: /"onboarding\.times\.title"|<PrayerGrid\b/,
    within: /^(app|components)\//,
    drawsWith: /<PrayerGrid\b/,
    home: "components/today/PrayerGrid.tsx",
    fails: {
      path: "components/onboarding/flow/steps/Fixture.tsx",
      text: 't("onboarding.times.title", { city })',
    },
  },
  // Onboarding's alerts and what-is-new pages sample Today's cards.
  {
    concept: "a sample of Today's cards on onboarding",
    shows: /\bPRAYER_ICONS\[|"onboarding\.(alerts\.turnOn|upgrade\.alertsTitle)"/,
    within: /^components\/onboarding\//,
    drawsWith: /<PrayerGrid\b/,
    home: "components/today/PrayerGrid.tsx",
    fails: {
      path: "components/onboarding/flow/Fixture.tsx",
      text: "<Icon as={PRAYER_ICONS[card.id]} />",
    },
  },
  {
    concept: "a prayer's name and time in a row of times",
    shows:
      /\bprayerNameKey\([\s\S]*\b(useClockTime|formatPrayerTime)\(|\b(useClockTime|formatPrayerTime)\([\s\S]*\bprayerNameKey\(/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<PrayerTimeCell\b/,
    home: "components/today/PrayerTimeCell.tsx",
    // Beside the cell, the time is not drawn again as one plain string, and the
    // cell is not handed the whole time as its figure with the period dropped.
    never:
      /^(?=[\s\S]*<PrayerTimeCell\b)[\s\S]*(>\s*\{\w+\??\.shown\}\s*<|\bfigure=\{[^}]*\.shown\}|\bperiod="")/,
    fails: [
      {
        path: "components/today/Fixture.tsx",
        text: "<PrayerTimeCell name={name} figure={time.figure} period={time.period} />\n<Text>\n  {time.shown}\n</Text>",
      },
      {
        path: "components/today/Fixture.tsx",
        text: '<PrayerTimeCell name={name} figure={time.shown} period="" />',
      },
    ],
  },
  // The day's timings placed by rhythmLine are drawn on the one bowl, or a small
  // copy on its rim.
  {
    concept: "the day's rhythm",
    shows: /\brhythmLine\(/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<Bowl(Rim)?\b/,
    home: "components/today/Bowl.tsx",
  },
  // Every view that shows a mode's swatch draws it with SkySwatch.
  {
    concept: "a mode's sky swatch",
    shows: /\bskySwatchFor\(/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<SkySwatch\b/,
    home: "components/ui/sky-preview/index.tsx",
  },
  // Every look of the Athkar reader shows the same counts and the same place:
  // it takes the session, and reads no count or index from the store itself.
  {
    concept: "a session's counts and place",
    shows:
      /\bcurrentProgress\b|\bcurrentAthkarIndex\b|\bAthkar(Look|Focus)Props\b|\buseAthkarSession\b/,
    within: /^components\/athkar\/(looks|session)\//,
    drawsWith:
      /^(?![\s\S]*\b(currentProgress|currentAthkarIndex)\b)[\s\S]*(\buseAthkarSession\(|\bAthkar(Look|Focus)Props\b|\bsession: AthkarSession\b)/,
    home: "hooks/useAthkarSession.ts",
    fails: {
      path: "components/athkar/looks/fixture/FixtureReader.tsx",
      text: "({ session }: AthkarLookProps) => useAthkarStore((s) => s.currentProgress)",
    },
  },
  // The reader and Focus wear the look a person chose, never one by name.
  {
    concept: "the Athkar reader's look",
    shows: /\/looks\/\w+\/look"|<\w+\.(Reader|Focus)\b/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\buseAthkarLook\(|\bATHKAR_LOOKS\[/,
    home: "components/athkar/looks/registry.ts",
  },
  // The Classic reader and its Focus stage draw the place with the same marks.
  {
    concept: "the Classic look's session position",
    shows: /\bsession\.marks\b/,
    within: /^components\/athkar\/looks\/classic\//,
    drawsWith: /<ClassicPosition(Marks)?\b/,
    home: "components/athkar/looks/classic/ClassicPosition.tsx",
  },
  // The Horizon reader and its Focus stage draw the place on the same arc.
  {
    concept: "the Horizon look's session position",
    shows: /\bsession\.marks\b/,
    within: /^components\/athkar\/looks\/horizon\//,
    drawsWith: /<HorizonArc\b/,
    home: "components/athkar/looks/horizon/HorizonArc.tsx",
  },
  // The Subha reader and its Focus stage draw the place with the same knots.
  {
    concept: "the Subha look's session position",
    shows: /\bsession\.marks\b/,
    within: /^components\/athkar\/looks\/subha\//,
    drawsWith: /<SubhaKnots\b/,
    home: "components/athkar/looks/subha/SubhaKnots.tsx",
    fails: {
      path: "components/athkar/looks/subha/Fixture.tsx",
      text: "<SessionMarks marks={session.marks} />",
    },
  },
  // The Subha reader and its Focus stage count on the same string of beads.
  {
    concept: "the Subha look's repeats",
    shows: /\bbeads(On|Across)\(|<SubhaString\b/,
    within: /^components\/athkar\/looks\/subha\//,
    drawsWith: /<SubhaString\b/,
    home: "components/athkar/looks/subha/SubhaString.tsx",
    fails: {
      path: "components/athkar/looks/subha/Fixture.tsx",
      text: "const lit = beadsAcross(count, target);",
    },
  },
  // The Subha reader and its Focus stage mark each round with the same dots.
  {
    concept: "the Subha look's rounds",
    shows: /\btensOf\(|<SubhaTens\b/,
    within: /^components\/athkar\/looks\/subha\//,
    drawsWith: /<SubhaTens\b/,
    home: "components/athkar/looks/subha/SubhaTens.tsx",
    fails: {
      path: "components/athkar/looks/subha/Fixture.tsx",
      text: "const { dots, lit } = tensOf(count, target);",
    },
  },
  // Every look's Focus stage writes the count, its change and target alike.
  {
    concept: "a Focus stage's count",
    shows: /\bstage\.(change|targetLine)\b|<FocusCount\b/,
    within: /^components\/athkar\/looks\/(?!classic\/)/,
    drawsWith: /<FocusCount\b/,
    home: "components/athkar/session/FocusCount.tsx",
    fails: {
      path: "components/athkar/looks/fixture/FixtureFocus.tsx",
      text: "<Text>{stage.targetLine}</Text>",
    },
  },
  // The Horizon and Subha readers and Focus stages write the place alike.
  {
    concept: "a session's place in figures",
    shows: /\b(reader|stage)\.figures\b|<SessionFigures\b/,
    within: /^components\/athkar\/looks\/(?!classic\/)/,
    drawsWith: /<SessionFigures\b/,
    home: "components/athkar/session/SessionFigures.tsx",
    fails: {
      path: "components/athkar/looks/fixture/FixtureReader.tsx",
      text: "<Text>{reader.figures}</Text>",
    },
  },
  // The Horizon and Subha readers write the count and undo on one line.
  {
    concept: "a reader's count line and undo",
    shows: /athkar\.session\.undo\b|athkar\.focus\.ofTarget\b|<ReaderCount\b/,
    within: /^components\/athkar\/looks\/(?!classic\/)/,
    drawsWith: /<ReaderCount\b/,
    fails: {
      path: "components/athkar/looks/fixture/FixtureReader.tsx",
      text: '<Button.Text>{t("athkar.session.undo")}</Button.Text>',
    },
  },
  // The Horizon and Subha readers end on the same Focus and audio controls.
  {
    concept: "a reader's Focus and audio controls",
    shows: /athkar\.session\.focus\.title\b|a11y\.athkar\.startAudioSession\b|<ReaderFoot\b/,
    within: /^components\/athkar\/looks\/(?!classic\/)/,
    drawsWith: /<ReaderFoot\b/,
    fails: {
      path: "components/athkar/looks/fixture/FixtureReader.tsx",
      text: '<Text>{t("athkar.session.focus.title")}</Text>',
    },
  },
  // Each look's reader names the next dhikr on the same line.
  {
    concept: "the dhikr that opens next",
    shows: /athkar\.focus\.next\b|\bathkarLine\(|\bsession\.next\b/,
    within: /^components\/athkar\/looks\//,
    drawsWith: /<NextDhikr\b/,
    home: "components/athkar/session/NextDhikr.tsx",
  },
  // A dhikr is a locale key or a person's own words; one resolver reads both.
  // Words drawn or spoken straight from `arabicText` skip it.
  {
    concept: "a dhikr's words",
    shows: /\bDhikrText\b|\bsplitAthkarText\(|\{\s*[\w.]+\.arabicText\s*\}\s*<\//,
    within: /^(components|hooks)\//,
    drawsWith:
      /^(?![\s\S]*(\b(splitAthkarText|resolveDhikrText)\(|\{\s*[\w.]+\.arabicText\s*\}\s*<\/|accessibilityLabel=\{[\w.]+\.arabicText\}))[\s\S]*(\buseDhikrText\(|\btext=\{|\btext: DhikrText\b)/,
    home: "hooks/useDhikrText.ts",
    fails: {
      path: "components/athkar/Fixture.tsx",
      text: "const words = splitAthkarText(t(item.text), locale)",
    },
  },
  // Morning, evening, a saved topic and a custom group count through a port.
  {
    concept: "a collection's count",
    shows: /\b(incrementCount(By)?|decrementCount)\b|\bcollectionSession\.\w+\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\bSessionPort\b/,
    fails: {
      path: "components/athkar/Fixture.tsx",
      text: "const add = useMyAthkarStore((s) => s.incrementCount)",
    },
  },
  // Every source holds a finished dhikr for the same pause before it moves.
  {
    concept: "the pause before the next dhikr",
    shows: /\bADVANCE_PAUSE_MS\b|\bcreateAdvance\(/,
    within: /^(?!constants\/)/,
    drawsWith: /\bcreateAdvance\(/,
    home: "utils/athkarSession.ts",
    fails: {
      path: "stores/fixture.ts",
      text: "setTimeout(() => moveOn(), ADVANCE_PAUSE_MS)",
    },
  },
  // The reader and Focus end a session on the same card.
  {
    concept: "a session's ending",
    shows: /athkar\.session\.(done|collectionDone)\b/,
    within: /^(app|components)\/.*\.tsx$/,
    // A screen hands its line to the reader or to Focus, which draw the card.
    drawsWith: /<SessionDone\b|\bdoneMessage=/,
    home: "components/athkar/session/SessionDone.tsx",
  },
  // Today and the style previews draw Today's head, bowl or row, alike.
  {
    concept: "Today's head in its style",
    shows: /\bTODAY_STYLE\.(BOWL|SIMPLE)\b|<CelestialRhythm\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<TodayHero\b/,
    home: "components/today/TodayHero.tsx",
  },
  // Every route's sky holds still while another screen covers it.
  {
    concept: "a route screen's sky",
    shows: /<(SkyBackground|ScreenSky)\b/,
    within: /^app\/.*\.tsx$/,
    drawsWith: /<ScreenSky\b/,
  },
  // The sky and Today's bowl draw the one sun, each at its own scale.
  {
    concept: "the sun",
    shows: /<SunGlyph\b|\bSUN_GLYPH\b/,
    within: /\.tsx$/,
    drawsWith: /<SunGlyph\b/,
    home: "components/ui/sky-background/SunGlyph.tsx",
  },
  // The sky and Today's bowl draw the one moon, in tonight's phase.
  {
    concept: "the moon",
    shows: /<MoonGlyph\b|\bMOON_GLYPH\b/,
    within: /\.tsx$/,
    drawsWith: /<MoonGlyph\b/,
    home: "components/ui/sky-background/MoonGlyph.tsx",
  },
  // A cell, the legend and the detail draw one moon disc.
  {
    concept: "a moon phase",
    shows: /\bmoonPath\(|\bisSightingDay\(|\bphaseName\(/,
    within: /\.tsx$/,
    drawsWith: /<MoonGlyph\b/,
    home: "components/ui/sky-background/MoonGlyph.tsx",
    fails: {
      path: "components/hijri/Fixture.tsx",
      text: "const lit = moonPath(12, 12, 9, phase, false);\nreturn <Path d={lit} />;",
    },
  },
  // A screen reader says "م" as morning, so a spoken time names its period.
  {
    concept: "a clock time a screen reader speaks",
    shows:
      /\buseClockTime\(|\b(formatPrayerTime|toLocaleTimeString)\([\s\S]*\baccessibilityLabel\b|\baccessibilityLabel\b[\s\S]*\b(formatPrayerTime|toLocaleTimeString)\(/,
    within: /\.tsx$/,
    drawsWith: /\bspokenClockTime\(|\buseClockTime\(/,
    home: "utils/spokenClockTime.ts",
  },
  // Today's card and the prayer's sheet name the prayer and its time alike.
  {
    concept: "a prayer card's name and time",
    shows: /\bprayerCards\(/,
    within: /\.tsx$/,
    drawsWith: /\busePrayerCardText\(/,
    home: "hooks/usePrayerCardText.ts",
  },
  // A screen reading why the device read failed offers the one way out.
  {
    concept: "the way out of a failed place or times fetch",
    shows: /\blocationDetails\.error\b|\bLOCATION_FAILURE\b|\blocation\.failure\./,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<LocationFailureOffer\b/,
    home: "components/location/LocationFailureOffer.tsx",
  },
  // Today and Location both say why Makkah's times stand in, and draw it alike.
  {
    concept: "the stand-in times notice",
    shows: /\btoday\.defaultLocation\.(body|awaitingTimes)\b|<StandInNotice\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<StandInNotice\b/,
    home: "components/location/StandInNotice.tsx",
  },
  // A screen naming how old a location fix is computes it by the one rule.
  {
    concept: "the age of a location fix",
    shows: /\bfixAgeOf\(|\bcompass\.locationSavedAge\b|\blocation\.device\.lastFound\b/,
    within: /^(app|components)\//,
    drawsWith: /\bfixAgeOf\(/,
    home: "utils/fixAge.ts",
  },
  // A screen naming whose place the times are for paints it on the one hero.
  {
    concept: "the place hero",
    shows: /\bPLACE_HERO_(TONE|PAINT)\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<PlaceHero\b/,
    home: "components/ui/place-hero/index.tsx",
  },
  // Today's notice slot and the Location screen draw the one city offer.
  {
    concept: "the city-change offer",
    shows: /\bcityOffer\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<CityChangeOffer\b/,
    home: "components/location/CityChangeOffer.tsx",
  },
  // The reader's ring and the Focus orbit hold the count at the target's width.
  {
    concept: "a dhikr's count, held at its target's width",
    shows: /\bDigitSizer\b|<CountFigure\b/,
    within: /^components\/athkar\//,
    drawsWith: /<CountFigure\b/,
    home: "components/athkar/looks/classic/CountFigure.tsx",
  },
  // The offer and Today's zone note say a clock difference in the same words.
  {
    concept: "the zone difference between two places",
    shows: /\buseZone(?:Line|Note)\(|\bzoneDifferenceMinutes\(|\blocation\.zone\./,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /\buseZone(?:Line|Note)\(/,
    home: "hooks/useZoneLine.ts",
  },
  // Location, the city offer and onboarding's picker show a run's steps.
  {
    concept: "the steps of a location update",
    shows: /\blocation\.update\.(step|steps|failed)\.|\buseLocationUpdate\(\)/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<LocationUpdateProgress\b/,
    home: "components/LocationUpdateProgress.tsx",
  },
  // Settings › Appearance and the day run's player say a mode and its phase.
  {
    concept: "the appearance kicker and phase note",
    shows: /\bsettings\.themes\.(preview|phases)\.|\bappearancePreview\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\bappearancePreview\(/,
    home: "utils/appearancePreview.ts",
  },
  // A file using the run's math or DAY_RUN, or holding a phase or clock
  // provider and a timer in one file, plays the day through DaySimulator.
  {
    concept: "the day passing",
    shows:
      /<DaySimulator\b|\bdayRun(Schedule|ClockAt|PhaseStartMs|LengthMs)\(|\bDAY_RUN\[|<(PhaseContext|SimulatedClockContext)\b[\s\S]*\bset(Timeout|Interval)\(|\bset(Timeout|Interval)\([\s\S]*<(PhaseContext|SimulatedClockContext)\b/,
    within: /^(app|components|hooks)\//,
    drawsWith: /<DaySimulator\b/,
    home: "components/today/DaySimulator.tsx",
  },
  // The Umrah's finish screen and Past Umrahs say a total in the same words.
  {
    concept: "an Umrah's total time",
    shows: /\bdurationMinutes\b/,
    within: /^(app\/umrah|components\/umrah)\/.*\.tsx$/,
    // The finish screen draws a total-only record through the table's line.
    // useDuration counts only where it formats the total itself.
    drawsWith: /\bdurationText\(|<UmrahTimeLine\b|\buseDuration\(\)\(\s*[\w.]*\bdurationMinutes\b/,
    home: "utils/durationText.ts",
    fails: [
      {
        path: "components/umrah/Fixture.tsx",
        text: "return <Text>{`${Math.floor(record.durationMinutes / 60)}h`}</Text>;",
      },
      {
        path: "components/umrah/Fixture.tsx",
        text: [
          "const total = useDuration();",
          "return <Text>{`${Math.floor(record.durationMinutes / 60)}h`}</Text>;",
        ].join("\n"),
      },
    ],
  },
  // The finish screen and a past Umrah's record draw the same time table.
  {
    concept: "a finished Umrah's time table",
    shows: /\brecordTable\(|<UmrahTimeTable\b|<UmrahRecordTimes\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<UmrahRecordTimes\b/,
    home: "components/umrah/UmrahRecordTimes.tsx",
    fails: {
      path: "components/umrah/Fixture.tsx",
      text: "return <UmrahTimeTable table={recordTable(record)} />;",
    },
  },
  // The Umrah's finish screen and Past Umrahs give its day in the same words.
  {
    concept: "the day a finished Umrah began",
    shows: /\brecord\.(hijriDate|gregorianDate)\b|\buseUmrahRecordDates\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /\buseUmrahRecordDates\(/,
    fails: {
      path: "components/umrah/Fixture.tsx",
      text: 'format(new Date(record.gregorianDate), "d MMMM yyyy")',
    },
  },
  // The Qada home, its batches and the batch sheet name a batch the same way.
  {
    concept: "a Qada batch's name, date added and days left",
    shows: /\buseBatchText\b|\bqada\.batch\.(unnamed|done|addedOn|addedToday)\b/,
    drawsWith: /\buseBatchText\(/,
    home: "hooks/useBatchText.ts",
    fails: { path: "components/qada/Fixture.tsx", text: 't("qada.batch.unnamed")' },
  },
  // A batch's date added and a recorded day read as the same Hijri day. Keyed on
  // the row's stamp, so formatting it any other way still counts as showing it.
  {
    concept: "a Qada row's day",
    shows: /\.created_at\b|\bdayLabelOf\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\buseQadaDayText\(/,
    home: "hooks/useQadaDayText.ts",
    fails: {
      path: "components/qada/Fixture.tsx",
      text: "new Date(day.created_at).toLocaleDateString()",
    },
  },
  // A file that plays a sound sample draws SoundPreview.
  {
    concept: "a sound's play and stop control",
    shows:
      /\bsoundPreviewManager\.playSource\(|\bpreviewSource\b|\buseSoundPreview\(|<SoundPreviewButton\b/,
    within: /^(app|components|hooks)\//,
    drawsWith: /<SoundPreview\b/,
    home: "components/ui/sound-preview/index.tsx",
  },
  // The prayer sheet and the alarm editor list the same sounds, the device's
  // included, so a ringtone picked in one is named in the other.
  {
    concept: "the alarm's sound list",
    shows:
      /\bgetAlarmSoundChoices\(|\bgetSystemAlarmSounds\(|\bSoundPicker\b[^;]*from "@\/components\/alarm(\/SoundPicker)?"/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\bSoundPicker\b[^;]*from "@\/components\/alarm(\/SoundPicker)?"/,
    home: "components/alarm/SoundPicker.tsx",
    fails: [
      {
        path: "components/alarm/Fixture.tsx",
        text: "const options = getAlarmSoundChoices(customSounds, t, value);",
      },
      {
        path: "components/prayer-detail/Fixture.tsx",
        text: 'import { SoundPicker } from "@/components/ui/sound-picker";\nconst options = getAlarmSoundChoices(customSounds, t, value);',
      },
    ],
  },
  {
    concept: "a wake-up board's answer card",
    shows: /\bANSWER_CARD_STATE\b/,
    within: /^components\/.*\.tsx$/,
    drawsWith: /<AnswerCard\b/,
    home: "components/alarm/challenges/AnswerCard.tsx",
    fails: {
      path: "components/alarm/challenges/Fixture.tsx",
      text: '<Box borderColor={state === ANSWER_CARD_STATE.WRONG ? "$danger" : "$fg"} />',
    },
  },
  // The task picker and the alarm guide both say when the way out appears.
  {
    concept: "the way out's sentence",
    shows: /\balarm\.task\.wayOutAfter\b|\bwayOutSentence\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\bwayOutSentence\(/,
    home: "utils/taskClock.ts",
    fails: {
      path: "components/alarm/Fixture.tsx",
      text: 't("alarm.task.wayOutAfter", { count: 2 })',
    },
  },
  // The task shell runs the quiet time the alarm guide states.
  {
    concept: "a task's quiet time length",
    shows: /\bQUIET_TIME_SECONDS\b|\bquietSecondsFor\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\bquietSecondsFor\(/,
    home: "utils/taskClock.ts",
    fails: {
      path: "components/alarm/Fixture.tsx",
      text: "screenReader ? QUIET_TIME_SECONDS.SCREEN_READER : QUIET_TIME_SECONDS.DEFAULT",
    },
  },
  // The ringing screen and the task offer the emergency quiet alike.
  {
    concept: "the emergency quiet offer",
    shows: /<EmergencyQuiet\b|\balarm\.quiet\.(button|noneLeft|confirm)\b|\bquietOfferFor\(/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<EmergencyQuiet\b/,
    home: "components/alarm/challenges/EmergencyQuiet.tsx",
    fails: { path: "components/alarm/Fixture.tsx", text: 't("alarm.quiet.button")' },
  },
  // Both show the running quiet and the time the alarm rings again alike.
  {
    concept: "the running emergency quiet",
    shows: /<QuietBanner\b|\balarm\.quiet\.banner\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<QuietBanner\b/,
    home: "components/alarm/challenges/QuietBanner.tsx",
    fails: { path: "components/alarm/Fixture.tsx", text: 't("alarm.quiet.banner", { time })' },
  },
  // The alarm screen and Today's banner say when a quiet ends alike.
  {
    concept: "the time a quiet or a snooze rings the alarm again",
    shows: /\balarm\.(quiet\.banner|banner\.ringsAgain)\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /\buseRingAgainTime\(/,
    home: "hooks/useRingAgainTime.ts",
    fails: {
      path: "components/Fixture.tsx",
      text: 't("alarm.banner.ringsAgain", { time: useClockTime()(end, zone).shown })',
    },
  },
  // The ringing screen and the stopped panel read the alarm's prayer alike.
  {
    concept: "an alarm's prayer time",
    shows: new RegExp(
      [
        /\balarm\.solved\.(began|begins)\b|\ba11y\.alarm\.ringingAt\b/.source,
        // The rules that pick those keys.
        /\b(ringingHeader|solvedLineKey)\(/.source,
        // A ring's time read against the stored days picks the prayer anew.
        /\btriggerTime\b[\s\S]*\b(today|tomorrow)Timings\b/.source,
        /\b(today|tomorrow)Timings\b[\s\S]*\btriggerTime\b/.source,
      ].join("|")
    ),
    within: /^(app|components|hooks)\//,
    drawsWith: /\buseAlarmPrayer\(/,
    home: "hooks/useAlarmPrayer.ts",
    fails: [
      {
        path: "components/alarm/Fixture.tsx",
        text: 't("alarm.solved.began", { prayer, time })',
      },
      {
        path: "components/alarm/HeaderFixture.tsx",
        text: "const header = ringingHeader(alarmType, false);",
      },
      {
        path: "hooks/useFixture.ts",
        text: [
          "const at = useAlarmStore((s) => s.getAlarm(id)?.triggerTime);",
          "const day = usePrayerTimesStore((s) => s.todayTimings);",
          't("alarm.types.fajr");',
        ].join("\n"),
      },
      {
        path: "components/alarm/OtherFixture.tsx",
        text: 'const day = tomorrowTimings;\nconst at = record.triggerTime;\nt("alarm.snoozed");',
      },
    ],
  },
  // The Alarms screen and its hero say when an alarm next rings alike.
  {
    concept: "an alarm's next ring time",
    shows: /alarm\.settings\.firesAt|\buse(AlarmRingTime|RingLine)\(/,
    // The hook alone writes the line: a file that names its key does not.
    drawsWith: /^(?![\s\S]*"alarm\.settings\.firesAt")[\s\S]*\buse(AlarmRingTime|RingLine)\(/,
    home: "hooks/useAlarmRingTime.ts",
    fails: [
      {
        path: "components/alarm/Fixture.tsx",
        text: 't("alarm.settings.firesAt", { day, time })',
      },
      {
        path: "components/alarm/BothFixture.tsx",
        text: 'const ring = useAlarmRingTime(type);\nt("alarm.settings.firesAt", { day, time });',
      },
    ],
  },
  // The Alarms hero and each alarm row draw the ring time alike.
  {
    concept: "an alarm's drawn ring time",
    shows: /\buseAlarmRingTime\(|\bring\.(line|time)\.shown\b|\bring\.day\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<RingTime\b/,
    home: "components/alarm/RingTime.tsx",
    fails: {
      path: "components/alarm/Fixture.tsx",
      text: "const ring = useAlarmRingTime(type);\n<Text>{ring.line.shown}</Text>",
    },
  },
  // The Hijri grid and the jump panel's months mark today alike.
  {
    concept: "the Hijri calendar's today mark",
    shows: /\bHIJRI_CALENDAR_TEST_ID\.TODAY_MARK\b|\bTODAY_MARK\[|<TodayMark\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<TodayMark\b/,
    home: "components/hijri/TodayMark.tsx",
    fails: {
      path: "components/hijri/Fixture.tsx",
      text: "<Box testID={HIJRI_CALENDAR_TEST_ID.TODAY_MARK} />",
    },
  },
  // The converter's range error and the jump panel's year error.
  {
    concept: "the Hijri screens' error line",
    shows: /\bTriangleAlert\b|<ErrorLine\b/,
    within: /^(app\/hijri-|components\/hijri\/)/,
    drawsWith: /<ErrorLine\b/,
    home: "components/ui/error-line/index.tsx",
    fails: { path: "components/hijri/Fixture.tsx", text: "<Icon as={TriangleAlert} />" },
  },
  // The calendar and the converter both say a sighting may differ.
  {
    concept: "the Hijri sighting note",
    shows: /hijriCalendar\.sighting"|<SightingNote\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<SightingNote\b/,
    home: "components/hijri/HijriNote.tsx",
    fails: { path: "app/fixture.tsx", text: 't("hijriCalendar.sighting")' },
  },
  // Today and the Hijri calendar both list the coming occasions.
  {
    concept: "the coming occasions",
    shows: /\bupcomingImportantDays\(|"importantDays\.upcoming"|<ComingOccasions\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<ComingOccasions\b/,
    home: "components/hijri/ComingOccasions.tsx",
    fails: [
      { path: "app/fixture.tsx", text: 't("importantDays.upcoming")' },
      { path: "components/today/Fixture.tsx", text: "upcomingImportantDays({ timezone })" },
    ],
  },
  // Today's own row and the calendar's list draw an occasion and its days alike.
  {
    concept: "an occasion's row and its days left",
    shows: /\buseImportantDayFormat\(|"importantDays\.(today|tomorrow|inDays)"|<OccasionRow\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<OccasionRow\b/,
    // Only the row words the days left and picks the chip.
    never: /\buseImportantDayFormat\(|"importantDays\.(today|tomorrow|inDays)"/,
    home: "components/hijri/OccasionRow.tsx",
    fails: [
      { path: "components/hijri/Row.tsx", text: "const { dayFigure } = useImportantDayFormat();" },
      {
        path: "components/hijri/Beside.tsx",
        text: '<OccasionRow occasion={occasion} /> <Text>{t("importantDays.today")}</Text>',
      },
    ],
  },
  // The Listen landing and the reciter sheet both say Listen is offline.
  {
    concept: "the Listen offline note",
    shows: /"quran\.listen\.offline\.title"|<OfflineNote\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<OfflineNote\b/,
    home: "components/quran/listen/OfflineNote.tsx",
    fails: { path: "components/quran/listen/Fixture.tsx", text: 't("quran.listen.offline.title")' },
  },
  // Listen, the shared player and the Athkar reciter card mark a reciter alike,
  // with the letter of the name and no photo.
  {
    concept: "a reciter's mark",
    shows: /\.avatar\b|<ReciterMark\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<ReciterMark\b/,
    home: "components/quran/listen/ReciterMark.tsx",
    // A photo beside the mark is a second renderer.
    never: /\.avatar\b/,
    fails: [
      { path: "components/athkar/Fixture.tsx", text: "<Image source={{ uri: reciter.avatar }} />" },
      {
        path: "components/athkar/Mixed.tsx",
        text: "<ReciterMark name={name} size={40} />\n<Image source={{ uri: reciter.avatar }} />",
      },
    ],
  },
  // The guide's first step and the finder's result both name the miqat found.
  {
    concept: "a miqat's name and distance",
    shows: /"umrah\.prepare\.miqat\.distanceKm"|<UmrahMiqatSummary\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<UmrahMiqatSummary\b/,
    home: "components/umrah/UmrahMiqatSummary.tsx",
    fails: { path: "components/umrah/Fixture.tsx", text: 't("umrah.prepare.miqat.distanceKm")' },
  },
  // The Prepare row, the finder's choices and the summary name a miqat alike.
  {
    concept: "a miqat's name in the app's language",
    shows: /\.name(Ar|En)\b|\bmiqatName\(/,
    within: /^(app|components)\//,
    drawsWith: /\bmiqatName\(/,
    home: "utils/umrahMiqat.ts",
    fails: {
      path: "components/umrah/Fixture.tsx",
      text: "{arabic ? miqat.nameAr : miqat.nameEn}",
    },
  },
  // The More row and the Listen card both say where a surah stopped.
  {
    concept: "where a surah stopped",
    shows: /"tools\.quranListen\.continue"|"a11y\.quran\.listen\.continue"|\buseContinuePlace\(/,
    within: /^(app|components)\//,
    drawsWith: /\buseContinuePlace\(/,
    home: "hooks/useContinuePlace.ts",
    fails: { path: "app/(tabs)/Fixture.tsx", text: 't("tools.quranListen.continue", { surah })' },
  },
  // Continue, Saved and recent say a surah's voice and its place in one line.
  {
    concept: "a surah's voice and place",
    shows:
      /"quran\.listen\.continue\.from"|"quran\.listen\.saved\.(fromStart|finished)"|<PlaceLine\b/,
    within: /^(app|components)\//,
    drawsWith: /<PlaceLine\b/,
    home: "components/quran/listen/PlaceLine.tsx",
    fails: {
      path: "components/quran/listen/Fixture.tsx",
      text: 't("quran.listen.saved.fromStart")',
    },
  },
  // The Listen list and the More row mark playing and paused audio alike.
  {
    concept: "the playback mark",
    shows: /\bPlayingBars\b|<PlaybackMark\b/,
    within: /^(app|components)\//,
    drawsWith: /<PlaybackMark\b/,
    home: "components/audio/PlaybackMark.tsx",
    fails: { path: "components/Fixture.tsx", text: "const PlayingBars = () => null;" },
  },
  // The Hijri date settings and the calendar's sheet set the adjustment alike.
  {
    concept: "the Hijri date adjustment",
    shows: /"settings\.hijri\.date\.adjustmentHead"|\bsetHijirOffset\(|<HijriAdjustment\b/,
    within: /^(app|components)\//,
    drawsWith: /<HijriAdjustment\b/,
    home: "components/hijri/HijriAdjustment.tsx",
    fails: { path: "app/Fixture.tsx", text: "setHijirOffset(1);" },
  },
  // Every spoken position reads minutes and seconds the same way.
  {
    concept: "a spoken playback time",
    shows: /"a11y\.quran\.listen\.at\.|\bspokenPlaybackTime\(/,
    drawsWith: /\bspokenPlaybackTime\(/,
    home: "utils/playbackTime.ts",
    fails: { path: "components/audio/Fixture.tsx", text: 't("a11y.quran.listen.at.minutes")' },
  },
  // The old Mushaf reader scrubs its pages with this slider.
  {
    concept: "the Mushaf page slider",
    shows: /\b(xToPage|pageToX)\b|<PageSlider\b/,
    within: /^(app|components)\//,
    drawsWith: /<PageSlider\b/,
    home: "components/quran/PageSlider.tsx",
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: "const xToPage = (x: number) => Math.round(x);",
    },
  },
  {
    concept: "the engine reader's recited word or verse mark",
    shows: /\brecitationBand\(|ENGINE_BAND\.RECITATION/,
    drawsWith: /\brecitationBand\(/,
    home: "utils/recitationFollow.ts",
    within: /^(components\/quran\/engine|utils)\//,
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: "const mark = { id: ENGINE_BAND.RECITATION, target: word };",
    },
  },
  // The engine reader scrubs its pages with its own slider.
  {
    concept: "the engine reader's page slider",
    shows: /\b(pageX|scrubbedPage)\(|<EnginePageSlider\b/,
    within: /^(app|components)\//,
    drawsWith: /<EnginePageSlider\b/,
    home: "components/quran/engine/chrome/EnginePageSlider.tsx",
    fails: {
      path: "components/quran/engine/Fixture.tsx",
      text: "const left = pageX(page, width);",
    },
  },
  // The engine reader names its reciter through one lookup; the old
  // reader's card keeps its own until it leaves with that reader.
  {
    concept: "the engine reader's reciter name",
    shows: /\breciterOf\(|\blocalizedName\(|\buseReaderReciterName\(/,
    within: /^components\/quran\/engine\//,
    drawsWith: /\buseReaderReciterName\(/,
    home: "hooks/useReaderReciterName.ts",
    fails: {
      path: "components/quran/engine/chrome/Fixture.tsx",
      text: "const name = quranReciterRegistry.localizedName(reciter, i18n.language);",
    },
  },
  // The engine reader's surah download goes through one hook, which keeps
  // it past the sheet's closing and decides when it failed.
  {
    concept: "the engine reader's surah download",
    shows: /\bdownloadSurah\(|\buseReaderSurahDownload\(/,
    within: /^components\/quran\/engine\//,
    drawsWith: /\buseReaderSurahDownload\(/,
    home: "hooks/useReaderSurahDownload.ts",
    fails: {
      path: "components/quran/engine/chrome/Fixture.tsx",
      text: "void quranAudioDownload.downloadSurah(recitation, surah, ayahCount, baseUrl);",
    },
  },
  // The player's bar and its sheet count a Repeat's rounds alike.
  {
    concept: "the round a Repeat plays",
    shows: /\bview\.repeat\b|"audioPlayer\.repeat\.round"/,
    within: /^(app|components)\//,
    drawsWith: /<RepeatRound\b/,
    home: "components/audio/RepeatRound.tsx",
    fails: {
      path: "components/audio/Fixture.tsx",
      text: '<Text>{t("audioPlayer.repeat.round", { round, total })}</Text>',
    },
    never: /"audioPlayer\.repeat\.round"|"a11y\.audioPlayer\.repeat(Round|UntilStop)"/,
  },
  // Both readers' settings list the edition images on the phone alike.
  {
    concept: "an edition's images on the phone",
    shows: /"quran\.settings\.deleteVersion"|<LibraryRow\b/,
    within: /^components\/quran\/(settings|engine)\//,
    drawsWith: /<LibraryRow\b/,
    home: "components/quran/settings/LibraryRow.tsx",
    fails: {
      path: "components/quran/engine/settings/Fixture.tsx",
      text: 't("quran.settings.deleteVersion", { name })',
    },
  },
  // The engine reader's banner and its settings show its pages alike.
  {
    concept: "the Mushaf pages on the phone",
    shows: /"quran\.engine\.(saved|onPhone)"|<MushafOnPhoneRow\b/,
    within: /^(app|components)\//,
    drawsWith: /<MushafOnPhoneRow\b/,
    home: "components/quran/engine/settings/MushafOnPhoneRow.tsx",
    fails: {
      path: "components/quran/engine/settings/Fixture.tsx",
      text: 't("quran.engine.saved", { size })',
    },
  },
  // The pages on the phone and the Mushaf choice share the controls.
  {
    concept: "a Mushaf download's bar and its action",
    shows: /<EngineDownloadControls\b/,
    within: /^components\/quran\/engine\/settings\//,
    drawsWith: /<EngineDownloadControls\b/,
    home: "components/quran/engine/settings/EngineDownloadControls.tsx",
    never: /"quran\.download\.(pause|resume|retry)"|<ProgressFilledTrack\b/,
    fails: [
      {
        path: "components/quran/engine/settings/Fixture.tsx",
        text: '<TextAction label={t("quran.download.pause")} onPress={pause} />',
      },
      {
        path: "components/quran/engine/settings/Bar.tsx",
        text: "<Progress value={40}>\n  <ProgressFilledTrack />\n</Progress>",
      },
    ],
  },
  {
    concept: "the Athkar session list",
    shows: /"athkar\.session\.current"|<SessionList\b/,
    within: /^(app|components)\//,
    drawsWith: /<SessionList\b/,
    home: "components/athkar/session/SessionList.tsx",
    never: /"athkar\.session\.current"/,
    fails: {
      path: "components/athkar/session/Fixture.tsx",
      text: 't("athkar.session.current")',
    },
  },
  // The Qada tab's end pane and the page its row opens draw the ledger alike.
  {
    concept: "what is owed and made up",
    shows: /"qada\.batches\.(owed|madeUp)"|<QadaLedger\b/,
    within: /^(app|components)\//,
    drawsWith: /<QadaLedger\b/,
    home: "components/Qada/QadaLedger.tsx",
    never: /"qada\.batches\.(owed|madeUp)"/,
    fails: { path: "components/Qada/Fixture.tsx", text: 't("qada.batches.owed")' },
  },
  // Today's sheet and the pane beside the prayers show a prayer's details alike.
  {
    concept: "a prayer's details",
    shows: /<(PrayerDetailBody|PrayerDetailHero|PrayerAlerts|AdjustmentRow|Sheet\w+State)\b/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /<PrayerDetailBody\b/,
    home: "components/prayer-detail/PrayerDetailBody.tsx",
    // The body alone puts the sections together.
    never: /<(PrayerDetailHero|PrayerAlerts|AdjustmentRow|Sheet\w+State)\b/,
    fails: [
      { path: "components/today/Fixture.tsx", text: "<PrayerDetailHero prayerId={id} />" },
      {
        path: "components/prayer-detail/Mixed.tsx",
        text: "<PrayerDetailBody prayerId={id} /> <PrayerAlerts prayerId={id} />",
      },
    ],
  },
  // More's Qibla tile and the Qibla screen read the bearing alike.
  {
    concept: "the Qibla bearing with its compass point",
    shows:
      /\bqiblaBearingText\b|\bcalculateQiblaDirection\([\s\S]*\bgetTranslatedCompassDirection\(/,
    within: /^(app|components|hooks)\//,
    drawsWith: /\bqiblaBearingText\(/,
    home: "utils/qiblaDegrees.ts",
    fails: {
      path: "hooks/Fixture.ts",
      text: "const b = calculateQiblaDirection(lat, lng); getTranslatedCompassDirection(b, t)",
    },
  },
  // More's Umrah card and its tile count the rites done alike.
  {
    concept: "the rites done of an Umrah",
    shows: /"tools\.umrah\.done"|\buseUmrahDone\b/,
    drawsWith: /\buseUmrahDone\(/,
    home: "hooks/useUmrahDone.ts",
    never: /"tools\.umrah\.done"/,
    fails: { path: "components/umrah/Fixture.tsx", text: 't("tools.umrah.done", { progress })' },
  },
  // The saved sheet and the Listening screen's pane list the saved surahs alike.
  {
    concept: "the saved surahs",
    shows: /\buseListenLibrary\(|<ListenLibrary\b/,
    within: /^(app|components)\//,
    drawsWith: /<ListenLibrary\b/,
    home: "components/quran/listen/ListenLibrary.tsx",
    fails: {
      path: "components/quran/listen/Fixture.tsx",
      text: "const saved = useListenLibrary();",
    },
  },
  // The Qibla screen and its details draw the bearing and its distance alike.
  {
    concept: "the Qibla bearing and its distance",
    shows: /"compass\.details\.(qibla|distance)"|<QiblaBearing\b/,
    within: /^(app|components)\//,
    drawsWith: /<QiblaBearing\b/,
    home: "components/compass/QiblaBearing.tsx",
    never: /"compass\.details\.(qibla|distance)"/,
    fails: { path: "components/compass/Fixture.tsx", text: 't("compass.details.qibla")' },
  },
  // Settings, Umrah and the alarm hub mark the row whose page is open alike.
  {
    concept: "the open row's mark",
    shows: /\bLIST_ROW_PART\.SELECTED\b|<SelectedMark\b|\bselectedRowProps\(/,
    within: /^(app|components)\/.*\.tsx$/,
    drawsWith: /^(?=[\s\S]*<SelectedMark\b)[\s\S]*\bselectedRowProps\(/,
    home: "components/ui/list-row/index.tsx",
    // A choice row's accent fill is another mark, so only the pressed tint counts.
    never:
      /\bLIST_ROW_PART\.SELECTED\b|\bselected\s*&&\s*\{\s*backgroundColor:\s*("\$pressed"|[\w.?]*\.press\b)/,
    fails: [
      {
        path: "components/alarm/hub/Fixture.tsx",
        text: '{...(selected && { backgroundColor: "$pressed" })}\n<Box testID={LIST_ROW_PART.SELECTED}>\n  <Icon as={Check} />\n</Box>',
      },
      {
        path: "components/settings/Fixture.tsx",
        text: '{...(selected && { backgroundColor: "$pressed" })}\n<SelectedMark />',
      },
    ],
  },
];

const FILES: readonly Source[] = sources(SRC).map((path) => ({
  path: relative(SRC, path),
  text: readFileSync(path, "utf8"),
}));

/** The files a rule covers that show its value without its renderer. */
const unrendered = (
  { shows, drawsWith, home, within, readers = [], never }: Rule,
  files: readonly Source[]
) =>
  files
    .filter(
      ({ path, text }) =>
        path !== home &&
        (within?.test(path) ?? true) &&
        ((shows.test(text) && !drawsWith.test(text) && !readers.includes(path)) ||
          (never?.test(text) ?? false))
    )
    .map(({ path }) => path);

describe.each(ONE_RENDERER)("$concept", (rule) => {
  const { shows, home, within, fails, readers } = rule;

  it("is shown somewhere, so this rule still guards something", () => {
    const showing = FILES.filter(
      ({ path, text }) => path !== home && (within?.test(path) ?? true) && shows.test(text)
    );
    expect(showing.length).toBeGreaterThan(0);
  });

  if (fails !== undefined) {
    it.each([fails].flat())("catches $path, shown without its renderer", (fixture) => {
      expect(unrendered(rule, [fixture])).toEqual([fixture.path]);
    });
  }

  if (readers !== undefined) {
    it.each(readers)("still has %s reading it", (path) => {
      expect(FILES.find((file) => file.path === path)?.text).toMatch(shows);
    });
  }

  it("is drawn by its one renderer wherever it is shown", () => {
    expect(unrendered(rule, FILES)).toEqual([]);
  });
});

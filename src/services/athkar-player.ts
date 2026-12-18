import { AUDIO_LOG_OPERATION } from "@/constants/logEvents/audio";
import { LOG_EVENT } from "@/constants/LogEvents";
import {
  createAudioLog,
  logAudioOperationFailure,
  tryAudioLog,
} from "@/services/audio/audioLogging";
import { SMART_PAUSE, getThikrId } from "@/constants/AthkarAudio";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import {
  AUDIO_CAUSE,
  AUDIO_COMMAND,
  AUDIO_OWNER,
  AUDIO_REPEAT,
  AUDIO_STATE,
  type AudioCause,
  type AudioState,
} from "@/constants/AudioEngine";
import { SECOND_MS } from "@/constants/AudioPlayer";
import { audioEngine, type AudioTrack } from "@/services/audio/audioEngine";
import { playbackTimer } from "@/services/audio/playbackTimer";
import { audioDownloadManager } from "@/services/athkar-audio-download";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { useAthkarStore } from "@/stores/athkar";
import { reciterRegistry, getLocalizedName } from "@/services/athkar-reciter-registry";
import { AppLogger } from "@/utils/appLogger";
import { resolveNowPlayingArtwork } from "@/utils/nowPlayingArtwork";
import { PLAYER_STATE, type PlayerState, type ReciterManifest } from "@/types/athkar-audio";
import type { Athkar, AthkarSessionType } from "@/types/athkar";
import i18n from "@/localization/i18n";
import { textIndexAt, textTurnAt, toSessionItems } from "@/utils/athkarSession";

const log = createAudioLog("athkar-audio");

// One file's recitation: a plain athkar loops it `repeatTarget` times;
// a group has one step per count, playing the text that count shows.
type Step = {
  athkarId: string;
  thikrId: string;
  url: string;
  repeatTarget: number;
  isGroup: boolean;
};

// A backward jump larger than this (seconds) means the current file looped —
// a track repeat restarts it at 0, so one repeat finished.
const LOOP_WRAP_DROP = 0.5;

// Drives the athkar session. The player is a dumb audio engine: it plays and
// loops the current file (track repeat) and reports progress. This service
// owns everything meaningful — which athkar, repeat counting, smart pause,
// advancement, and session completion — and only ever tells the player which
// file to play. Player lifecycle events never decide session state.
class AthkarPlayer {
  private static instance: AthkarPlayer;
  private initialized = false;

  // True while the player holds this session's queue of step files.
  private loaded = false;

  private sessionType: AthkarSessionType = ATHKAR_TYPE.MORNING;
  private reciterId: string | null = null;
  private manifest: ReciterManifest | null = null;

  // The session plan and our position within it — the source of truth.
  private plan: Step[] = [];
  private stepIndex = 0;
  private repeatDone = 0;
  private uniqueAthkarIds: string[] = [];

  private lastPosition = 0;
  private stepDuration = 0;
  // True while we reposition the player ourselves, so the resulting progress
  // reset and track-change aren't misread as a loop or an external skip.
  private advancing = false;
  private isSmartPausing = false;
  private userStopping = false;

  private smartPauseTimer: ReturnType<typeof setTimeout> | null = null;
  // Ends the silence's wait: true when it ran out, false when cut short.
  private endSmartPause: ((ranOut: boolean) => void) | null = null;

  private readonly channel = audioEngine.channel(AUDIO_OWNER.ATHKAR, {
    onTrack: (index) => this.onTrack(index),
    onState: (state, cause) => this.onState(state, cause),
    onProgress: (position, duration, seeked, rate) =>
      this.onProgress(position, duration, seeked, rate),
    // Another owner took the player: drop this session before it loads.
    onEvict: () => this.teardown(),
    onCommand: (command) => {
      if (command === AUDIO_COMMAND.STOP) void this.stop();
    },
  });

  private constructor() {
    playbackTimer.attach(AUDIO_OWNER.ATHKAR, {
      pause: () => this.pause(),
      setVolume: (volume) => this.channel.setVolume(volume),
      pauseAtItemEnd: (on) => this.channel.pauseAtTrackEnd(on),
    });
  }

  static getInstance(): AthkarPlayer {
    if (!AthkarPlayer.instance) {
      AthkarPlayer.instance = new AthkarPlayer();
    }
    return AthkarPlayer.instance;
  }

  // ─── Store Access Helpers ─────────────────────────────────────────

  private get store() {
    return useAthkarAudioStore.getState();
  }

  private get athkarStore() {
    return useAthkarStore.getState();
  }

  private setPlayerState(state: PlayerState) {
    this.athkarStore.setPlayerState(state);
  }

  /** Enters or leaves the silence between athkar, here and in the store. */
  private setSmartPausing(on: boolean) {
    this.isSmartPausing = on;
    if (this.athkarStore.smartPausing !== on) this.athkarStore.setSmartPausing(on);
  }

  // ─── Initialize ───────────────────────────────────────────────────

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    // A queue holds one group order; a new order ends it, so audio and text agree.
    useAthkarStore.subscribe((now, before) => {
      if (now.settings.groupOrder !== before.settings.groupOrder && this.loaded) {
        void this.stop();
      }
    });
    await this.syncRate();
    log.d("Player", "athkar player initialized");
  }

  // ─── Queue Building ────────────────────────────────────────────────

  async buildQueue(
    athkarList: Athkar[],
    manifest: ReciterManifest,
    reciterId: string,
    sessionType: AthkarSessionType
  ): Promise<void> {
    await this.initialize();
    await this.channel.acquire();

    this.reciterId = reciterId;
    this.manifest = manifest;
    this.sessionType = sessionType;
    this.clearSmartPauseTimer();
    this.setSmartPausing(false);
    this.advancing = false;
    this.stepIndex = 0;
    this.repeatDone = 0;
    this.lastPosition = 0;
    this.stepDuration = 0;

    // Build the plan: one step per file, repeats kept as a count (not expanded).
    const plan: Step[] = [];
    const groupOrder = this.athkarStore.settings.groupOrder;
    const items = toSessionItems(athkarList, groupOrder);
    for (const [i, athkar] of athkarList.entries()) {
      if (athkar.group) {
        // A step per count keeps step position equal to count; a partial group breaks that.
        if (athkar.group.audioIds.some((id) => !manifest.files[id])) continue;
        for (let count = 0; count < athkar.count; count++) {
          const audioId = athkar.group.audioIds[textIndexAt(items[i], count)];
          const file = manifest.files[audioId];
          const local = await audioDownloadManager.getLocalPath(reciterId, audioId);
          plan.push({
            athkarId: athkar.id,
            thikrId: audioId,
            url: local ?? file.url,
            repeatTarget: 1,
            isGroup: true,
          });
        }
        continue;
      }

      const thikrId = getThikrId(athkar.order, sessionType) ?? athkar.id;
      const file = manifest.files[thikrId];
      if (!file) continue;
      const local = await audioDownloadManager.getLocalPath(reciterId, thikrId);
      plan.push({
        athkarId: athkar.id,
        thikrId,
        url: local ?? file.url,
        repeatTarget: this.getEffectiveRepeats(athkar.count),
        isGroup: false,
      });
    }

    if (plan.length === 0) {
      log.w("Player", "No tracks available for queue");
      return;
    }

    this.plan = plan;
    this.uniqueAthkarIds = [];
    const seen = new Set<string>();
    for (const step of plan) {
      if (!seen.has(step.athkarId)) {
        seen.add(step.athkarId);
        this.uniqueAthkarIds.push(step.athkarId);
      }
    }

    // Native queue = the plain step files, no recitation metadata.
    const title = this.getSessionTitle();
    const artist = this.getReciterName();
    const artwork = resolveNowPlayingArtwork();
    const tracks: AudioTrack[] = plan.map((step) => ({ title, artist, url: step.url, artwork }));

    // Loop the current file; the service advances once its repeats are
    // counted, so the player never moves on by itself.
    this.loaded = false;
    playbackTimer.trackMoved(AUDIO_OWNER.ATHKAR);
    if (!(await this.channel.load(tracks, { repeat: AUDIO_REPEAT.TRACK }))) {
      log.w("Player", "Queue replaced before it loaded");
      return;
    }
    this.loaded = true;
    // The order subscriber sees only a loaded queue; this covers a change during the load.
    if (this.athkarStore.settings.groupOrder !== groupOrder) {
      await this.stop();
      return;
    }

    const first = plan[0];
    this.athkarStore.setSessionProgress({ current: 1, total: this.uniqueAthkarIds.length });
    this.athkarStore.setCurrentTrack(first.thikrId, first.athkarId);
    this.athkarStore.setRepeatProgress({ current: 0, total: first.repeatTarget });
    this.computeGroupProgress(first.athkarId, first.thikrId);

    // Streaming (undownloaded) files are a common stall/error source — record how
    // many so a shared log shows whether playback ran off local files or the CDN.
    const streamed = plan.filter((s) => s.url === manifest.files[s.thikrId]?.url).length;
    log.i(
      "Player",
      `Queue built: ${plan.length} steps, ${this.uniqueAthkarIds.length} thikrs, ${sessionType}, ` +
        `reciter=${reciterId}, ${streamed > 0 ? `${streamed}/${plan.length} streamed` : "all local"}`
    );
  }

  // ─── Playback Control ──────────────────────────────────────────────

  async play(): Promise<void> {
    await this.initialize();
    await this.channel.play();
  }

  async pause(): Promise<void> {
    await this.channel.pause();
  }

  async next(): Promise<void> {
    if (!this.loaded) return;
    this.clearSmartPauseTimer();
    const nextIndex = this.stepIndex + 1;
    if (nextIndex >= this.plan.length) {
      await this.completeSession();
      return;
    }
    await this.goToStep(nextIndex, this.plan[this.stepIndex].athkarId);
  }

  async previous(): Promise<void> {
    if (!this.loaded) return;
    this.clearSmartPauseTimer();
    // Restart the current step if we're partway through it, else step back.
    if (this.repeatDone === 0 && this.lastPosition < 1.5 && this.stepIndex > 0) {
      await this.goToStep(this.stepIndex - 1, this.plan[this.stepIndex].athkarId);
    } else {
      await this.goToStep(this.stepIndex, this.plan[this.stepIndex].athkarId);
    }
  }

  async stop(): Promise<void> {
    this.userStopping = true;
    try {
      await this.channel.pause();
      await this.teardown();
    } finally {
      this.userStopping = false;
    }
    log.i("Player", "Stopped");
  }

  async seekTo(seconds: number): Promise<void> {
    await this.channel.seek(seconds);
    this.lastPosition = seconds;
    this.store.setPosition(seconds);
  }

  async setPlaybackRate(rate: number): Promise<void> {
    this.store.setPlaybackRate(rate);
    await this.syncRate();
  }

  // The engine keeps the rate for the next load, and applies it now if this
  // session plays.
  private async syncRate(): Promise<void> {
    try {
      await this.channel.setRate(this.store.playbackRate);
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.SYNC_RATE, error);
    }
  }

  /** Plays the dhikr from its current count; false when no track started. */
  async jumpTo(athkarId: string): Promise<boolean> {
    if (!this.loaded) return false;
    const stepIdxs: number[] = [];
    for (let i = 0; i < this.plan.length; i++) {
      if (this.plan[i].athkarId === athkarId) stepIdxs.push(i);
    }
    if (stepIdxs.length === 0) {
      log.w("Player", `jumpTo: athkarId ${athkarId} not found in plan`);
      return false;
    }

    // Resume at the recitation matching the current count.
    const progressItem = this.athkarStore.currentProgress.find((p) => p.athkarId === athkarId);
    const currentCount = progressItem?.currentCount ?? 0;

    let target: number;
    let resumeRepeat = 0;
    if (this.plan[stepIdxs[0]].isGroup) {
      // Groups have one step per item — the count selects which item.
      target = stepIdxs[Math.min(currentCount, stepIdxs.length - 1)];
    } else {
      // Non-group is a single looping step — the count is how many repeats done.
      target = stepIdxs[0];
      resumeRepeat = Math.min(currentCount, this.plan[target].repeatTarget);
    }

    this.clearSmartPauseTimer();
    this.repeatDone = resumeRepeat;
    log.i(
      "Player",
      `Start: ${athkarId} @ step ${target}, repeat ${resumeRepeat}/${this.plan[target].repeatTarget}`
    );
    return this.playStep(target, true, null);
  }

  async startAndJumpTo(athkarId: string): Promise<void> {
    // Mark the tapped athkar as loading so its list card can show a spinner
    // immediately; cleared when the store leaves the loading state.
    this.athkarStore.setLoadingAthkarId(athkarId);
    if (this.loaded) {
      await this.jumpTo(athkarId);
      return;
    }

    const { selectedReciterId } = this.store;
    if (!selectedReciterId) {
      log.w("Player", "startAndJumpTo: no reciter selected");
      return;
    }

    const { currentType, morningAthkarList, eveningAthkarList } = this.athkarStore;
    const athkarList = currentType === ATHKAR_TYPE.MORNING ? morningAthkarList : eveningAthkarList;

    const manifest = await reciterRegistry.fetchManifest(selectedReciterId);
    if (!manifest) {
      log.w("Player", "startAndJumpTo: failed to fetch manifest");
      return;
    }

    this.setPlayerState(PLAYER_STATE.LOADING);
    try {
      await this.buildQueue(athkarList, manifest, selectedReciterId, currentType);
      const built = this.plan;
      if (await this.jumpTo(athkarId)) return;
      // A start stopped or replaced while it waited leaves the player to what followed.
      if (this.plan !== built) return;
      log.w("Player", "startAndJumpTo: no track started");
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.START_AND_JUMP, error);
    }
    // A failed start leaves no queue and no loading dhikr, so the next can run.
    await this.teardown();
  }

  // ─── Advancement (app-driven) ──────────────────────────────────────

  // Position the player on a step and play it. `athkarChanged` drives whether the
  // UI does a full athkar transition; `completedAthkarId` marks the prior athkar
  // done (for the completion animation) on a natural advance. Resolves false
  // when the player rejects the track.
  private async playStep(
    index: number,
    athkarChanged: boolean,
    completedAthkarId: string | null
  ): Promise<boolean> {
    const step = this.plan[index];
    if (!step) return false;
    this.stepIndex = index;
    this.lastPosition = 0;
    this.advancing = true;
    playbackTimer.trackMoved(AUDIO_OWNER.ATHKAR);
    let started = true;
    try {
      // Select then start: a lone command right after a load is dropped
      // before the track is ready, so issue both.
      await this.channel.jumpTo(index);
      await this.channel.play();
    } catch (error) {
      tryAudioLog(() =>
        AppLogger.event(
          LOG_EVENT.AUDIO_TRACK_FAILED,
          { owner: AUDIO_OWNER.ATHKAR, track: index + 1 },
          error
        )
      );
      started = false;
    } finally {
      this.advancing = false;
    }
    // The session ended or was replaced during the move: the step is not its own.
    if (this.plan[index] !== step) return false;
    this.syncUI(step, athkarChanged, completedAthkarId);
    return started;
  }

  // Manual navigation (next/previous, lock screen): reposition without counting.
  private async goToStep(index: number, fromAthkarId: string): Promise<void> {
    this.repeatDone = 0;
    const changed = this.plan[index]?.athkarId !== fromAthkarId;
    await this.playStep(index, changed, null);
  }

  // One repeat of the current file finished (detected via a progress wrap).
  private async onRepeatComplete(): Promise<void> {
    const step = this.plan[this.stepIndex];
    if (!step) return;

    this.repeatDone += 1;
    this.athkarStore.incrementCount(step.athkarId, true);

    if (this.repeatDone < step.repeatTarget) {
      this.athkarStore.setRepeatProgress({ current: this.repeatDone, total: step.repeatTarget });
      this.computeGroupProgress(step.athkarId, step.thikrId);
      return;
    }

    // Step done — advance, or complete the session if it was the last.
    const nextIndex = this.stepIndex + 1;
    if (nextIndex >= this.plan.length) {
      await this.completeSession();
      return;
    }

    const prevAthkarId = step.athkarId;
    const next = this.plan[nextIndex];
    const athkarChanged = next.athkarId !== prevAthkarId;

    // Smart pause only between different athkar, matching the reading rhythm.
    if (athkarChanged) {
      const pauseMs = this.getSmartPause(this.stepDuration);
      // A silence cut short hands the step to whatever cut it.
      if (pauseMs > 0 && !(await this.smartPause(pauseMs))) return;
    }

    this.repeatDone = 0;
    log.d(
      "Player",
      `advance -> step ${nextIndex} ${next.thikrId}${athkarChanged ? " (new athkar)" : ""}`
    );
    await this.playStep(nextIndex, athkarChanged, athkarChanged ? prevAthkarId : null);
  }

  // ─── Native Event Handlers ─────────────────────────────────────────

  private onProgress(position: number, duration: number, seeked: boolean, rate: number): void {
    if (!this.loaded) return;
    this.store.setPosition(position);
    if (duration > 0) {
      this.store.setDuration(duration);
      this.stepDuration = duration;
    }
    playbackTimer.itemLeft(AUDIO_OWNER.ATHKAR, this.sessionLeftMs(position, duration, rate));

    if (this.advancing || this.isSmartPausing || seeked) {
      this.lastPosition = position;
      return;
    }

    // A backward jump means the track repeat looped the file: one repeat done.
    if (duration > 0 && this.lastPosition > position + LOOP_WRAP_DROP) {
      this.lastPosition = position;
      void this.onRepeatComplete();
      return;
    }
    this.lastPosition = position;
  }

  // Milliseconds until the session ends, once its last recitation sounds.
  private sessionLeftMs(position: number, duration: number, rate: number): number | null {
    return this.onLastRecitation && duration > 0
      ? ((duration - position) / rate) * SECOND_MS
      : null;
  }

  // The last repeat of the session's last step.
  private get onLastRecitation(): boolean {
    const step = this.plan[this.stepIndex];
    return this.stepIndex === this.plan.length - 1 && this.repeatDone === step?.repeatTarget - 1;
  }

  // Only fires for changes we didn't initiate — i.e. lock-screen / notification
  // controls. Our own repositioning sets `advancing`. Sync our plan position.
  private onTrack(index: number): void {
    if (this.advancing) return;
    // The same track again is a replay: it starts with no pause at its end.
    if (index === this.stepIndex) playbackTimer.trackMoved(AUDIO_OWNER.ATHKAR);
    if (index === this.stepIndex || !this.plan[index]) return;

    const fromAthkarId = this.plan[this.stepIndex]?.athkarId ?? null;
    this.stepIndex = index;
    this.repeatDone = 0;
    this.lastPosition = 0;
    playbackTimer.trackMoved(AUDIO_OWNER.ATHKAR);
    const step = this.plan[index];
    this.syncUI(step, step.athkarId !== fromAthkarId, null);
  }

  private onState(state: AudioState, cause?: AudioCause): void {
    if (!this.loaded) return;
    // The player paused at the end of the session's last recitation, for the
    // timer; it counts once however often it is reported.
    if (state === AUDIO_STATE.PAUSED && cause === AUDIO_CAUSE.END && this.onLastRecitation) {
      playbackTimer.playing(AUDIO_OWNER.ATHKAR, false);
      void this.onRepeatComplete();
      return;
    }
    // Ignore state churn we caused ourselves (repositioning / smart pause).
    if (this.advancing || this.isSmartPausing) return;
    const sounding = state === AUDIO_STATE.PLAYING || state === AUDIO_STATE.BUFFERING;
    playbackTimer.playing(AUDIO_OWNER.ATHKAR, sounding);

    if (state === AUDIO_STATE.PLAYING) {
      this.setPlayerState(PLAYER_STATE.PLAYING);
    } else if (state === AUDIO_STATE.PAUSED || state === AUDIO_STATE.STOPPED) {
      // Never treat a stop as end-of-session — completion is our decision. Reflect
      // it only as a pause so the UI stays truthful when the player halts.
      if (!this.userStopping && this.athkarStore.playerState === PLAYER_STATE.PLAYING) {
        if (state === AUDIO_STATE.STOPPED) {
          log.w("Player", "Playback stopped unexpectedly mid-session");
        }
        this.setPlayerState(PLAYER_STATE.PAUSED);
      }
    }
  }

  // ─── UI Sync ───────────────────────────────────────────────────────

  private syncUI(step: Step, athkarChanged: boolean, completedAthkarId: string | null): void {
    const thikrNumber = this.uniqueAthkarIds.indexOf(step.athkarId);
    const sessionProgress =
      thikrNumber !== -1
        ? { current: thikrNumber + 1, total: this.uniqueAthkarIds.length }
        : this.athkarStore.sessionProgress;

    if (athkarChanged) {
      const { currentType, morningAthkarList, eveningAthkarList } = this.athkarStore;
      const list = currentType === ATHKAR_TYPE.MORNING ? morningAthkarList : eveningAthkarList;
      const newIndex = list.findIndex((a) => a.id === step.athkarId);
      this.athkarStore.transitionTrack({
        previousAthkarId: completedAthkarId,
        newAthkarId: step.athkarId,
        newThikrId: step.thikrId,
        repeatProgress: { current: this.repeatDone, total: step.repeatTarget },
        sessionProgress,
        newIndex: newIndex !== -1 ? newIndex : this.athkarStore.currentAthkarIndex,
      });
    } else {
      this.athkarStore.setRepeatProgress({ current: this.repeatDone, total: step.repeatTarget });
      this.athkarStore.setCurrentTrack(step.thikrId, step.athkarId);
    }
    this.computeGroupProgress(step.athkarId, step.thikrId);
  }

  // ─── Teardown ──────────────────────────────────────────────────────

  private async completeSession(): Promise<void> {
    log.i("Player", "Session complete");
    playbackTimer.itemEnded(AUDIO_OWNER.ATHKAR);
    await this.channel.pause().catch(() => {});
    await this.teardown();
  }

  private async teardown(): Promise<void> {
    this.clearSmartPauseTimer();
    const had = this.loaded;
    this.loaded = false;
    // The sound comes back while this session still holds the player.
    await playbackTimer.released(AUDIO_OWNER.ATHKAR);
    if (had) await this.channel.clear().catch(() => {});
    this.plan = [];
    this.uniqueAthkarIds = [];
    this.stepIndex = 0;
    this.repeatDone = 0;
    this.lastPosition = 0;
    this.stepDuration = 0;
    this.setSmartPausing(false);
    this.advancing = false;

    this.athkarStore.resetPlaybackState();
    this.store.setPosition(0);
    this.store.setDuration(0);
    this.channel.release();
  }

  // ─── Helpers ───────────────────────────────────────────────────────

  private getEffectiveRepeats(totalRepeats: number): number {
    const repeatLimit = this.store.repeatLimit;
    if (repeatLimit === "all") return totalRepeats;
    return Math.min(repeatLimit as number, totalRepeats);
  }

  private getSmartPause(audioDuration: number): number {
    if (audioDuration < SMART_PAUSE.SHORT_THRESHOLD) return SMART_PAUSE.SHORT_PAUSE;
    if (audioDuration < SMART_PAUSE.LONG_THRESHOLD) return SMART_PAUSE.MEDIUM_PAUSE;
    return SMART_PAUSE.LONG_PAUSE;
  }

  private getSessionTitle(): string {
    return i18n.t(`athkar.${this.sessionType}`);
  }

  private getReciterName(): string {
    if (!this.reciterId) return "";
    const catalog = reciterRegistry.getCachedCatalog();
    if (!catalog) return this.reciterId;
    const reciter = catalog.reciters.find((r) => r.id === this.reciterId);
    if (!reciter) return this.reciterId;
    return getLocalizedName(reciter.name, i18n.language) || this.reciterId;
  }

  /** Holds the silence between athkar; false if it was cut short. */
  private async smartPause(ms: number): Promise<boolean> {
    let end = null as ((ranOut: boolean) => void) | null;
    this.setSmartPausing(true);
    try {
      this.setPlayerState(PLAYER_STATE.LOADING);
      await this.channel.pause();
      return await new Promise<boolean>((resolve) => {
        end = resolve;
        this.endSmartPause = resolve;
        this.smartPauseTimer = setTimeout(() => resolve(true), ms);
      });
    } finally {
      // A cut has ended it already; a failed pause or the full wait ends here.
      if (end === null || this.endSmartPause === end) {
        this.endSmartPause = null;
        this.smartPauseTimer = null;
        this.setSmartPausing(false);
      }
    }
  }

  // A silence cut short never reaches its own end, so it ends here.
  private clearSmartPauseTimer() {
    if (this.smartPauseTimer) {
      clearTimeout(this.smartPauseTimer);
      this.smartPauseTimer = null;
      this.endSmartPause?.(false);
      this.endSmartPause = null;
      this.setSmartPausing(false);
    }
  }

  // ─── Group Progress ──────────────────────────────────────────────

  private computeGroupProgress(athkarId: string, thikrId: string): void {
    const { currentType, morningAthkarList, eveningAthkarList, currentProgress, settings } =
      this.athkarStore;
    const list = currentType === ATHKAR_TYPE.MORNING ? morningAthkarList : eveningAthkarList;
    const athkar = list.find((a) => a.id === athkarId);

    if (!athkar?.group) {
      this.athkarStore.setGroupProgress(null);
      return;
    }

    const { group } = athkar;
    const progressItem = currentProgress.find((p) => p.athkarId === athkarId);
    const currentCount = progressItem?.currentCount ?? 0;
    const totalCount = progressItem?.totalCount ?? athkar.count;

    const groupIndex = group.audioIds.indexOf(thikrId);
    const [item] = toSessionItems([athkar], settings.groupOrder);
    const { turn, of } = textTurnAt(item, currentCount);

    this.athkarStore.setGroupProgress({
      groupIndex: groupIndex !== -1 ? groupIndex : 0,
      itemsPerRound: group.itemsPerRound,
      round: turn,
      totalRounds: of,
      count: currentCount,
      totalCount,
    });
  }

  // ─── Getters ───────────────────────────────────────────────────────

  isActive(): boolean {
    const state = this.athkarStore.playerState;
    return state !== PLAYER_STATE.IDLE && state !== PLAYER_STATE.ENDED;
  }

  getCurrentAthkarId(): string | null {
    return this.athkarStore.currentAthkarId;
  }
}

export const athkarPlayer = AthkarPlayer.getInstance();

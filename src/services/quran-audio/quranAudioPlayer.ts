import { AUDIO_LOG_OPERATION } from "@/constants/logEvents/audio";
import { LOG_EVENT } from "@/constants/LogEvents";
import {
  createAudioLog,
  logAudioOperationFailure,
  tryAudioLog,
} from "@/services/audio/audioLogging";
import {
  AUDIO_CAUSE,
  AUDIO_COMMAND,
  AUDIO_OWNER,
  AUDIO_REPEAT,
  AUDIO_STATE,
  type AudioCause,
  type AudioRepeat,
  type AudioState,
} from "@/constants/AudioEngine";
import { audioEngine, type AudioTrack } from "@/services/audio/audioEngine";
import { playbackTimer } from "@/services/audio/playbackTimer";
import { atTrackEnd } from "@/services/audio/progressTick";
import { type PlaybackTimer, usePlaybackTimerStore } from "@/stores/playbackTimer";
import { SECOND_MS, TIMER_KIND } from "@/constants/AudioPlayer";
import { type QuranRepeatRound, useQuranAudioStore } from "@/stores/quranAudio";
import { REPEAT_CARRY, type RepeatCarry } from "@/constants/QuranRepeat";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { useQuranStore } from "@/stores/quran";
import { QuranContentDB } from "@/services/quran-content-db";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { trackPlay } from "@/services/quran-audio/playStats";
import { startListenPlaceRecorder } from "@/services/quran-audio/listenPlace";
import { QuranManifestService } from "@/services/quran-manifest";
import {
  remoteAyahUrl,
  remoteSurahUrl,
  buildAyahRange,
} from "@/services/quran-audio/quranAudioUrl";
import {
  LISTEN_PLACE,
  QURAN_HEARD,
  QURAN_PLAY_ERROR,
  type SurahStep,
} from "@/constants/QuranListen";
import {
  QURAN_PLAYER_STATE,
  QURAN_LISTEN_MODE,
  QURAN_GRANULARITY,
  QURAN_QUEUE_KIND,
  isReaderEligible,
  type QuranQueueItem,
  type QuranQueueKind,
  type QuranListenMode,
  type QuranPlayError,
  type QuranRecitation,
} from "@/types/quran-audio";
import {
  nextRound,
  repeatPlan,
  repeatTracks,
  roundOf,
  type AyahsIn,
  type RepeatChoice,
  type RepeatQueue,
  type RepeatTracks,
} from "@/services/quran-audio/repeatPlan";
import { localizedSurahName } from "@/utils/surahName";
import { voiceLine } from "@/utils/quranListen";
import { adjacentSurah, playErrorOf, stepBetween, SURAH_COUNT } from "@/utils/surahStep";
import { readOffline } from "@/utils/network";
import { resolveNowPlayingArtwork } from "@/utils/nowPlayingArtwork";
import { getUserAgent } from "@/utils/userAgent";
import { AppLogger } from "@/utils/appLogger";
import i18n from "@/localization/i18n";

const log = createAudioLog("quran-audio");

// Two playback shapes share one player:
//  - Listen (gapless): one playlist of all 114 surah files, so the OS lock-screen
//    next/previous move between surahs natively and upcoming surahs prebuffer.
//    Rebuilt only when the reciter changes; switching surah is a native skip.
//  - Reader (per-ayah): a single-surah queue of ayah files.
// Each track change records which surah/ayah is now sounding as currentAyah.
class QuranAudioPlayer {
  private static instance: QuranAudioPlayer;
  // True while the player holds a queue of this service's.
  private loaded = false;
  private items: QuranQueueItem[] = [];
  private userStopping = false;
  // Bumped on every play*(); a build only commits if it's still the latest.
  private buildToken = 0;
  // True once the current load reached PLAYING. Android delivers the replaced
  // playlist's stopped/end + progress events late; a queue-end can't precede
  // PLAYING, so such events arriving before it are stale and ignored.
  private reachedPlaying = false;
  // The full-surah playlist is memoized per reciter; null once torn down or when
  // an ayah queue is loaded instead.
  private surahPlaylistReciter: string | null = null;
  // The download revision the playlist's file paths were read at.
  private surahPlaylistRevision = -1;
  private isSurahPlaylist = false;
  // The play whose queue the player holds; an error from an older one is stale.
  private loadedToken = 0;
  // True while a surah step resolves, so a second press waits its turn.
  private stepping = false;
  // Where a surah asked to start part-way should sound, and how many short
  // samples are still dropped while the seek lands.
  private startAt: { at: number; samplesLeft: number } | null = null;
  // The way a lock screen or headset moved the surah playlist, until that
  // surah plays.
  private outsideStep: SurahStep | null = null;
  // The player paused at the surah's end for the timer; its next track change
  // is the move on from there, not another end.
  private endPaused = false;
  // The Repeat that plays, the queue index that sounds, and whether that
  // track reached its end: a looped one-track round counts only past it.
  private repeatRun: RepeatRun | null = null;
  private at: number | null = null;
  private trackEnded = false;
  // How far the sounding track's clock went, the seconds of it that played,
  // since when it plays, and when its report came: unheard tracks in a row
  // end the play (see heard), retried from the first of them.
  private trackPeak = 0;
  private trackPlayed = 0;
  private playingSince: number | null = null;
  private reportedAt = 0;
  private readonly loggedAyahs = new Set<string>();
  private logsAyahProgress = false;
  private unheardInRow = 0;
  private unheardFrom: number | null = null;
  // Plays a failed reader play again; a failed surah plays its surah.
  private replay: (() => Promise<boolean>) | null = null;
  private readonly channel = audioEngine.channel(AUDIO_OWNER.QURAN, {
    onTrack: (index, cause) => this.onTrack(index, cause),
    onState: (state, cause) => this.onState(state, cause),
    onProgress: (position, duration, seeked, rate) => {
      // Drop stale progress from a replaced playlist (see reachedPlaying).
      if (!this.reachedPlaying) return;
      if (atTrackEnd(position, duration)) this.trackEnded = true;
      // A jump before the track sounded is its start, not a seek within it.
      const seek = seeked && this.trackPeak > 0;
      this.trackPeak = Math.max(this.trackPeak, position);
      // The ended surah stays at its end; a sample well short of it while
      // playing is the surah sounding again, not its own last sample.
      if (this.endPaused) {
        const sounding = this.store.playerState === QURAN_PLAYER_STATE.PLAYING;
        if (!sounding || atTrackEnd(position, duration)) return;
        this.endPaused = false;
      }
      // A surah that reports progress has sounded; its failure is ordinary.
      this.outsideStep = null;
      if (this.startedAtStart(position)) return;
      const { currentSurah: surah, currentAyah: ayah } = this.store;
      if (this.logsAyahProgress && surah !== null && ayah !== null) {
        const key = `${surah}:${ayah}`;
        if (!this.loggedAyahs.has(key)) {
          this.loggedAyahs.add(key);
          tryAudioLog(() =>
            AppLogger.event(LOG_EVENT.AUDIO_AYAH_PROGRESS, {
              surah,
              ayah,
              position_ms: Math.round(position * SECOND_MS),
              duration_ms: Math.round(duration * SECOND_MS),
            })
          );
        }
      }
      this.store.setProgress(position, duration, Date.now(), rate, seek);
      playbackTimer.itemLeft(AUDIO_OWNER.QURAN, this.surahLeftMs(position, duration, rate));
    },
    onEvict: () => this.endSession(),
    onCommand: (command) => {
      if (command === AUDIO_COMMAND.STOP) void this.stop();
    },
    onOtherAcquire: () => this.store.setPlayError(null),
  });

  constructor() {
    startListenPlaceRecorder();
    playbackTimer.attach(AUDIO_OWNER.QURAN, {
      pause: () => this.pause(),
      setVolume: (volume) => this.channel.setVolume(volume),
      pauseAtItemEnd: (on) => this.channel.pauseAtTrackEnd(on),
    });
    // A timer for the surah's end lets a repeated surah end.
    usePlaybackTimerStore.subscribe((now, before) => {
      if (this.loaded && waitsForSurahEnd(now.timer) !== waitsForSurahEnd(before.timer)) {
        void this.applyRepeatMode();
      }
    });
  }

  static getInstance(): QuranAudioPlayer {
    if (!QuranAudioPlayer.instance) QuranAudioPlayer.instance = new QuranAudioPlayer();
    return QuranAudioPlayer.instance;
  }

  private get store() {
    return useQuranAudioStore.getState();
  }

  // Listen plays gapless (surah) files; the landing resolves the same way.
  private resolveListenRecitation() {
    return quranReciterRegistry.resolveListenRecitation(this.store.listenRecitationId);
  }

  // The reader plays per-ayah files; fall back to the first ayah reciter if the
  // stored selection is a gapless (Listen) reciter.
  private async resolveReaderRecitation() {
    const chosen = await quranReciterRegistry.getRecitationById(this.store.readerRecitationId);
    if (chosen && isReaderEligible(chosen)) return chosen;
    const readers = await quranReciterRegistry.readerRecitations();
    return readers[0] ?? null;
  }

  // Repeat mode is a live projection of the listen mode. REPEAT_SURAH loops the
  // current surah — one track in the surah playlist ("track"), the whole ayah
  // queue in the reader ("Playlist"). A timer for the surah's end suppresses
  // repeat so the surah actually ends. Every other mode plays through.
  private repeatFor(surahPlaylist: boolean): AudioRepeat {
    if (waitsForSurahEnd(usePlaybackTimerStore.getState().timer)) return AUDIO_REPEAT.OFF;
    // A looped Repeat round plays again until its last round starts.
    if (this.repeatRun) {
      const loops = this.repeatRun.loops && roundsLeft(this.store.repeat);
      return loops ? AUDIO_REPEAT.QUEUE : AUDIO_REPEAT.OFF;
    }
    if (this.store.listenMode !== QURAN_LISTEN_MODE.REPEAT_SURAH) return AUDIO_REPEAT.OFF;
    return surahPlaylist ? AUDIO_REPEAT.TRACK : AUDIO_REPEAT.QUEUE;
  }

  private async applyRepeatMode(): Promise<void> {
    await this.channel.setRepeat(this.repeatFor(this.isSurahPlaylist));
  }

  // Change the listen mode and, if a queue is loaded, re-apply it to the running
  // player so switching the mode mid-playback takes effect immediately.
  async setListenMode(mode: QuranListenMode): Promise<void> {
    this.store.setListenMode(mode);
    if (this.loaded) await this.applyRepeatMode();
  }

  async setPlaybackRate(rate: number): Promise<void> {
    this.store.setPlaybackRate(rate);
    await this.syncRate();
  }

  // The engine keeps the rate for the next load, and applies it at once if Quran
  // audio plays.
  private async syncRate(): Promise<void> {
    try {
      await this.channel.setRate(this.store.playbackRate);
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.SYNC_RATE, error);
    }
  }

  // Milliseconds until the surah ends: the whole file in the surah playlist,
  // the last ayah's in the reader. Null while more of the surah follows.
  private surahLeftMs(position: number, duration: number, rate: number): number | null {
    if (duration <= 0 || (!this.isSurahPlaylist && !this.onLastItem)) return null;
    return ((duration - position) / rate) * SECOND_MS;
  }

  private get onLastItem(): boolean {
    // A Repeat's surah end is its round's end.
    if (this.repeatRun) return this.at !== null && (this.at + 1) % this.repeatRun.roundLength === 0;
    const last = this.items.at(-1);
    const { currentSurah, currentAyah } = this.store;
    return currentSurah === last?.surah && currentAyah === last?.ayah;
  }

  // Best-effort warm-up for the Listen surface: pre-fetches the manifest (so a
  // later play* skips the API round trip) and issues a tiny ranged GET for the
  // first surah, which warms the connection (reused for every surah) and caches
  // that first file. A HEAD would only warm the connection, not the cache.
  // Failures are ignored — playback does its own fetching regardless.
  async warmUp(): Promise<void> {
    try {
      const recitation = await this.resolveListenRecitation();
      const manifest = await QuranManifestService.fetchManifest();
      if (!recitation || !manifest) return;
      await fetch(remoteSurahUrl(manifest.baseUrl, recitation, 1), {
        headers: { Range: "bytes=0-1", "User-Agent": getUserAgent() },
      });
    } catch {
      // warm-up only; playback fetches for itself
    }
  }

  // Play a surah from the gapless full-surah playlist. Reuses the loaded playlist
  // (a native skip to the surah) unless the reciter changed, so switching surahs
  // and the lock-screen next/previous are instant rather than a rebuild.
  // One line capturing everything needed to reproduce a playback session from a
  // shared log: which surface, reciter, ayah range, and the reader settings that
  // shape read-along/scroll behaviour.
  private logSessionContext(
    surface: string,
    recitationId: string,
    surah: number,
    fromAyah: number,
    toAyah: number
  ): void {
    const q = useQuranStore.getState();
    const range = toAyah !== fromAyah ? `${fromAyah}-${toAyah}` : `${fromAyah}`;
    log.i(
      "Context",
      `${surface} reciter=${recitationId} ${surah}:${range} scroll=${q.scrollDirection} readerMode=${q.readerMode} version=${q.currentVersion} readAlong=${q.readAlong} gran=${q.readAlongGranularity}`
    );
  }

  // Plays a surah in the given voice, or else the chosen one, resolved here;
  // `startAt` seconds in, when given.
  async playSurah(
    surah: number,
    recitation?: QuranRecitation | null,
    startAt?: number
  ): Promise<void> {
    // Re-tapping the same surah with the same reciter resumes rather than
    // restarting; a reciter change falls through to a rebuild. Compare against
    // the RESOLVED recitation (mirrors the rebuild path below) since the stored
    // preference may not be surah-granular and gets substituted.
    const resolvedRecitation = recitation ?? (await this.resolveListenRecitation());
    if (
      surah === this.store.currentSurah &&
      this.loaded &&
      this.isSurahPlaylist &&
      this.surahPlaylistReciter === resolvedRecitation?.id &&
      this.store.playerState !== QURAN_PLAYER_STATE.IDLE &&
      // The surah the timer ended plays again from its start.
      !this.endPaused
    ) {
      if (this.store.playerState === QURAN_PLAYER_STATE.PAUSED) await this.resume();
      return;
    }

    const token = ++this.buildToken;
    this.startPlay();
    this.startAt = null;
    this.store.setPlayError(null);
    // Reflect the target immediately so the mini-player shows a loading spinner
    // the instant the surah is tapped, before init/handoff and the network fetch.
    this.store.setCurrentAyah(surah, 1);
    this.store.setPlayerState(QURAN_PLAYER_STATE.LOADING);
    // A surah queue from the first moment, so the player's steps never shift.
    if (resolvedRecitation) {
      this.store.setQueue({
        kind: QURAN_QUEUE_KIND.SURAH,
        surah,
        fromAyah: 1,
        toAyah: 1,
        recitationId: resolvedRecitation.id,
      });
    }

    try {
      await this.channel.acquire();
      await this.syncRate();

      const recitation = resolvedRecitation;
      const manifest = await QuranManifestService.fetchManifest();
      if (!recitation || !manifest) {
        log.w("Player", "no recitation or manifest");
        await this.failSurah(surah, QURAN_PLAY_ERROR.STREAM, token);
        return;
      }

      this.logSessionContext("listen", recitation.id, surah, 1, 1);
      trackPlay(recitation.id);

      const reuse =
        this.isSurahPlaylist &&
        this.loaded &&
        this.surahPlaylistReciter === recitation.id &&
        // A surah saved or deleted since changes which tracks are local files.
        this.surahPlaylistRevision === useQuranDownloadStore.getState().revision;

      if (!reuse) {
        // Read before the file paths, so a save mid-build counts as a change.
        const revision = useQuranDownloadStore.getState().revision;
        const artist = await this.voiceLineOf(recitation);
        const artwork = resolveNowPlayingArtwork();
        const items: QuranQueueItem[] = [];
        const tracks: AudioTrack[] = [];
        for (let n = 1; n <= SURAH_COUNT; n++) {
          // Prefer a downloaded file; fall back to streaming from the CDN.
          const url =
            quranAudioDownload.getSurahFilePath(recitation.id, n, recitation.fileFormat) ??
            remoteSurahUrl(manifest.baseUrl, recitation, n);
          items.push({ surah: n, ayah: 1, url });
          tracks.push({ title: localizedSurahName(n), artist, url, artwork });
        }

        // A newer play superseded us while resolving; it owns the player now.
        if (token !== this.buildToken) return;

        this.loaded = false;
        const repeat = this.repeatFor(true);
        if (!(await this.channel.load(tracks, { startAt: surah - 1, repeat }))) return;
        if (token !== this.buildToken) return;
        this.items = items;
        this.loaded = true;
        this.surahPlaylistReciter = recitation.id;
        this.surahPlaylistRevision = revision;
        this.isSurahPlaylist = true;
      } else {
        if (token !== this.buildToken) return;
        await this.channel.jumpTo(surah - 1);
      }

      if (token !== this.buildToken) return;
      this.loadedToken = token;
      this.store.setCurrentAyah(surah, 1);
      this.store.setFromDevice(
        playErrorOf(this.items[surah - 1].url) === QURAN_PLAY_ERROR.DOWNLOAD
      );
      await this.applyRepeatMode();
      if (startAt) {
        this.startAt = { at: startAt, samplesLeft: LISTEN_PLACE.SEEK_SAMPLES };
        this.store.setProgress(startAt, 0, Date.now(), this.store.playbackRate);
        await this.channel.seek(startAt);
      }
      await this.channel.play();
    } catch (error) {
      tryAudioLog(() =>
        AppLogger.event(LOG_EVENT.AUDIO_QURAN_TRACK_FAILED, { surah, ayah: 1 }, error)
      );
      if (token === this.buildToken) await this.failSurah(surah, QURAN_PLAY_ERROR.STREAM, token);
    }
  }

  // Drops samples short of the start, seeking once more, for SEEK_SAMPLES at most.
  private startedAtStart(position: number): boolean {
    const pending = this.startAt;
    if (pending === null) return false;
    const { at, samplesLeft } = pending;
    if (position >= at - LISTEN_PLACE.SEEK_SLACK || samplesLeft <= 0) {
      this.startAt = null;
      return false;
    }
    if (samplesLeft === LISTEN_PLACE.SEEK_SAMPLES) {
      log.i("Player", `start at ${at}s missed (at ${position.toFixed(1)}s); seeking again`);
      void this.channel.seek(at).catch(() => {});
    }
    this.startAt = { at, samplesLeft: samplesLeft - 1 };
    return true;
  }

  // The line under the surah's name on the system's media card.
  private async voiceLineOf(recitation: QuranRecitation): Promise<string> {
    const reciter = await quranReciterRegistry.reciterOf(recitation.id);
    const name = reciter ? quranReciterRegistry.localizedName(reciter, i18n.language) : "";
    return voiceLine(i18n.t.bind(i18n), name, recitation.style);
  }

  // Plays the failed surah again, from a fresh playlist.
  async retry(): Promise<void> {
    if (this.replay) {
      await this.replay();
      return;
    }
    const surah = this.store.playError?.surah;
    if (surah) await this.playSurah(surah);
  }

  // The surah a step from `from` reaches, or null; offline, only one saved
  // in the voice the step plays. The steps and their disabled state use it.
  // A render passes the download revision, so a save or delete re-reads it.
  stepTarget(
    from: number,
    step: SurahStep,
    offline: boolean,
    recitation: QuranRecitation | null,
    _revision?: number
  ): number | null {
    const saved = (surah: number) =>
      recitation !== null &&
      quranAudioDownload.getSurahFilePath(recitation.id, surah, recitation.fileFormat) !== null;
    return adjacentSurah(from, step, (surah) => !offline || saved(surah));
  }

  // Plays the next or previous surah in one voice, the given one or else the
  // chosen one; a press during a step is ignored.
  async playAdjacent(
    step: SurahStep,
    offline: boolean,
    recitation?: QuranRecitation | null
  ): Promise<void> {
    const from = this.store.playError?.surah ?? this.store.currentSurah;
    if (this.stepping || from === null) return;
    this.stepping = true;
    try {
      const voice = recitation ?? (await this.resolveListenRecitation());
      const target = this.stepTarget(from, step, offline, voice);
      if (target !== null) await this.playSurah(target, voice);
    } finally {
      this.stepping = false;
    }
  }

  // Ends the session, keeping which surah failed and why, unless a newer
  // play has started since. A reader play names its queue and how to retry.
  private async failSurah(
    surah: number,
    kind: QuranPlayError,
    token: number,
    reader?: { queue: QuranQueueKind; recitationId: string; replay: () => Promise<boolean> }
  ): Promise<void> {
    await this.teardown(token);
    if (token !== this.buildToken) return;
    this.replay = reader?.replay ?? null;
    this.store.setPlayError({
      surah,
      kind,
      queue: reader?.queue,
      recitationId: reader?.recitationId,
    });
  }

  // Build a per-ayah queue [fromAyah..toAyah] within one surah (reader path),
  // preferring downloaded files.
  private async playAyahRange(
    kind: QuranQueueKind,
    surah: number,
    fromAyah: number,
    toAyah: number,
    repeat: RepeatStart | null = null
  ): Promise<boolean> {
    const token = ++this.buildToken;
    this.startPlay();
    const run = repeat && { ...repeat, ...repeatTracks(repeat.plan) };
    this.repeatRun = run;
    this.store.setRepeat(run && { choice: run.choice, round: run.round, rounds: run.plan.rounds });
    this.store.setPlayError(null);
    this.store.setFromDevice(false);
    this.store.setCurrentAyah(surah, fromAyah);
    this.store.setPlayerState(QURAN_PLAYER_STATE.LOADING);

    try {
      await this.channel.acquire();
      await this.syncRate();

      const recitation = await this.resolveReaderRecitation();
      const manifest = await QuranManifestService.fetchManifest();
      if (!recitation || !manifest) {
        log.w("Player", "no recitation or manifest");
        await this.teardown();
        return false;
      }

      let items: QuranQueueItem[];
      const urlOf = (s: number, a: number) => remoteAyahUrl(manifest.baseUrl, recitation, s, a);
      if (run) {
        // A Repeat plays ayah files only; a surah file cannot hold a passage.
        if (recitation.granularity === QURAN_GRANULARITY.SURAH) {
          await this.teardown();
          return false;
        }
        items = run.tracks.map((ref) => ({ ...ref, url: urlOf(ref.surah, ref.ayah) }));
      } else if (recitation.granularity === QURAN_GRANULARITY.SURAH) {
        items = [{ surah, ayah: 1, url: remoteSurahUrl(manifest.baseUrl, recitation, surah) }];
      } else {
        items = buildAyahRange(surah, fromAyah, toAyah, urlOf);
      }
      if (recitation.granularity !== QURAN_GRANULARITY.SURAH) {
        for (const item of items) {
          const local = await quranAudioDownload.getLocalPath(
            recitation.id,
            item.surah,
            item.ayah,
            recitation.fileFormat
          );
          if (local) item.url = local;
        }
      }

      const localCount = items.filter((it) => it.url.startsWith("file")).length;
      this.logSessionContext("reader", recitation.id, surah, fromAyah, toAyah);
      trackPlay(recitation.id);
      log.i(
        "Player",
        `ayah ${surah}:${fromAyah}-${toAyah} tracks=${items.length} local=${localCount} remote=${items.length - localCount}`
      );

      const artist = await this.voiceLineOf(recitation);
      const artwork = resolveNowPlayingArtwork();
      const tracks: AudioTrack[] = items.map((item) => ({
        title: localizedSurahName(item.surah),
        artist,
        url: item.url,
        artwork,
      }));

      if (token !== this.buildToken) return false;

      this.loaded = false;
      if (!(await this.channel.load(tracks, { repeat: this.repeatFor(false) }))) return false;
      if (token !== this.buildToken) return false;

      this.items = items;
      this.loaded = true;
      this.loadedToken = token;
      this.surahPlaylistReciter = null;
      this.isSurahPlaylist = false;
      this.logsAyahProgress = recitation.granularity === QURAN_GRANULARITY.AYAH;
      const toSurah = run?.choice.to.surah;
      this.store.setQueue({ kind, surah, fromAyah, toAyah, toSurah, recitationId: recitation.id });
      this.store.setCurrentAyah(surah, fromAyah);
      await this.applyRepeatMode();
      // A listed Repeat starts at its round; a looped one at its only round.
      await this.channel.jumpTo(run && !run.loops ? (run.round - 1) * run.roundLength : 0);
      await this.channel.play();
      // A stop or another owner during these awaits leaves the commands unrun.
      return token === this.buildToken && this.channel.owns();
    } catch (error) {
      tryAudioLog(() =>
        AppLogger.event(LOG_EVENT.AUDIO_QURAN_TRACK_FAILED, { surah, ayah: fromAyah }, error)
      );
      if (token === this.buildToken) await this.teardown();
      return false;
    }
  }

  // A play moves the player to a new track or queue.
  private startPlay(): void {
    this.logsAyahProgress = false;
    this.loggedAyahs.clear();
    this.replay = null;
    this.repeatRun = null;
    this.at = null;
    this.trackEnded = false;
    this.unheardInRow = 0;
    this.unheardFrom = null;
    this.store.setRepeat(null);
    this.reachedPlaying = false;
    this.endPaused = false;
    playbackTimer.trackMoved(AUDIO_OWNER.QURAN);
  }

  // Each resolves true once the ayahs play, false where they did not start.
  async playAyah(surah: number, ayah: number): Promise<boolean> {
    return this.playAyahRange(QURAN_QUEUE_KIND.AYAH, surah, ayah, ayah);
  }

  async playFromHere(surah: number, ayah: number): Promise<boolean> {
    const last = (await QuranContentDB.getSurah(surah))?.ayahCount ?? ayah;
    return this.playAyahRange(QURAN_QUEUE_KIND.FROM_HERE, surah, ayah, last);
  }

  // Plays a passage round after round, as the listener chose. Nothing that
  // plays stops unless the reader's reciter can repeat it.
  async playRepeat(choice: RepeatChoice, ayahsIn: AyahsIn): Promise<boolean> {
    let plan;
    try {
      plan = repeatPlan(choice, ayahsIn);
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.REPEAT, error);
      return false;
    }
    return this.startRepeat({ choice, plan, round: 1 });
  }

  // Continues the reader's queue on a new reciter: a Repeat carries over at
  // its round where the reciter can repeat, else recitation goes on without it.
  async continueOnReciter(surah: number, ayah: number): Promise<RepeatCarry> {
    const run = this.repeatRun;
    const round = this.store.repeat?.round;
    if (!run || round === undefined) {
      await this.playFromHere(surah, ayah);
      return REPEAT_CARRY.NONE;
    }
    if (!(await this.canRepeat())) {
      await this.playFromHere(surah, ayah);
      return REPEAT_CARRY.DROPPED;
    }
    const started = await this.playRun({ choice: run.choice, plan: run.plan, round });
    return started ? REPEAT_CARRY.KEPT : REPEAT_CARRY.FAILED;
  }

  // A Repeat plays only on a reciter with a file per ayah, checked before
  // anything that plays stops.
  private async startRepeat(start: RepeatStart): Promise<boolean> {
    return (await this.canRepeat()) && this.playRun(start);
  }

  private playRun(start: RepeatStart): Promise<boolean> {
    const { from, to } = start.choice;
    return this.playAyahRange(QURAN_QUEUE_KIND.REPEAT, from.surah, from.ayah, to.ayah, start);
  }

  // Repeat needs a reciter with a file per ayah.
  async canRepeat(): Promise<boolean> {
    const recitation = await this.resolveReaderRecitation();
    return recitation?.granularity === QURAN_GRANULARITY.AYAH;
  }

  async pause(): Promise<void> {
    await this.channel.pause();
  }

  private showItem(item: QuranQueueItem): void {
    this.store.setCurrentAyah(item.surah, item.ayah);
    this.store.setFromDevice(playErrorOf(item.url) === QURAN_PLAY_ERROR.DOWNLOAD);
  }

  async resume(): Promise<void> {
    if (!this.loaded) return;
    await this.channel.play();
  }

  async seekTo(position: number): Promise<void> {
    if (!this.loaded) return;
    // A seek on the surah the timer ended plays that surah from there.
    const fromEnd = this.endPaused;
    // Reflect the new position immediately so the scrubber doesn't flash back to
    // the old spot before the player's next (coarse) progress tick arrives.
    this.endPaused = false;
    this.store.setProgress(
      position,
      this.store.duration,
      Date.now(),
      this.store.playbackRate,
      true
    );
    await this.channel.seek(position);
    if (fromEnd) await this.channel.play();
  }

  async stop(): Promise<void> {
    this.userStopping = true;
    try {
      const token = this.buildToken;
      // A player that cannot pause still ends the session.
      await this.channel.pause().catch(() => {});
      // A play started during the pause owns the player now.
      if (token !== this.buildToken) return;
      await this.endSession();
    } finally {
      this.userStopping = false;
    }
  }

  isActive(): boolean {
    return this.store.playerState !== QURAN_PLAYER_STATE.IDLE;
  }

  private onTrack(index: number, cause?: AudioCause): void {
    if (!this.loaded) return;
    const item = this.items[index];
    if (!item) return;
    const now = Date.now();
    const doubled = index === this.at && (now - this.reportedAt) / 1000 < QURAN_HEARD.NONE;
    if (!doubled) {
      const playedOn = cause === AUDIO_CAUSE.END || cause === AUDIO_CAUSE.REPEAT;
      if (playedOn && this.at !== null && !this.heard()) {
        this.unheardFrom ??= this.at;
        this.unheardInRow += 1;
      } else {
        this.unheardFrom = null;
        this.unheardInRow = 0;
      }
      if (this.unheardInRow >= QURAN_HEARD.IN_A_ROW && this.unheardFrom !== null) {
        void this.failUnheard(this.unheardFrom);
        return;
      }
      this.reportedAt = now;
      this.trackPeak = 0;
      this.trackPlayed = 0;
      // A track that starts while the player plays sounds from now.
      if (this.playingSince !== null) this.playingSince = now;
    }
    this.countRound(index, cause);
    const natural = cause === AUDIO_CAUSE.END;
    if (!this.logsAyahProgress)
      log.i("Player", `track ${item.surah}:${item.ayah} cause=${cause ?? "?"} natural=${natural}`);
    const from = this.store.currentSurah;
    // A start place belongs to its own surah; a move away gives it up.
    if (from !== item.surah) this.startAt = null;
    this.outsideStep =
      cause === AUDIO_CAUSE.OUTSIDE && this.isSurahPlaylist && from !== null && from !== item.surah
        ? stepBetween(from - 1, index, this.items.length)
        : null;

    const fromEnd = this.endPaused;
    this.endPaused = false;
    // A surah's natural end reaches the timer first: one the player did not
    // pause at pauses here. STOP mode then ends the session before currentAyah
    // moves, so the next surah's name never flashes.
    if (this.isSurahPlaylist && natural && !fromEnd) {
      // The surah played to its end, whatever its last sample said.
      const { duration, playbackRate } = this.store;
      if (duration > 0) this.store.setProgress(duration, duration, Date.now(), playbackRate);
      playbackTimer.itemEnded(AUDIO_OWNER.QURAN);
      if (this.store.listenMode === QURAN_LISTEN_MODE.STOP) {
        void this.stop();
        return;
      }
    } else {
      playbackTimer.trackMoved(AUDIO_OWNER.QURAN);
    }

    this.showItem(item);
    // The next surah starts at 0, so the end never reads as its place.
    if (natural || fromEnd) this.store.setProgress(0, 0, Date.now(), this.store.playbackRate);
  }

  // A listed round is where its track sits. A looped round counts on a
  // played-out move back to an earlier track; a one-track round, only once
  // that track reached its end, so a doubled report counts once.
  private countRound(index: number, cause?: AudioCause): void {
    const from = this.at;
    const ended = this.trackEnded;
    this.at = index;
    this.trackEnded = false;
    const run = this.repeatRun;
    const repeat = this.store.repeat;
    if (!run || !repeat) return;
    let round = roundOf(index, run.roundLength);
    if (run.loops) {
      const wrapped = cause === AUDIO_CAUSE.END || cause === AUDIO_CAUSE.REPEAT;
      if (!wrapped || (run.roundLength === 1 && !ended)) return;
      round = nextRound({ round: repeat.round, from, to: index, length: run.roundLength });
    }
    if (round === repeat.round) return;
    this.store.setRepeat({ ...repeat, round });
    if (run.loops && !roundsLeft(this.store.repeat)) void this.applyRepeatMode();
  }

  // Adds the time the player played since the last count, as seconds of audio.
  private countPlayed(): void {
    if (this.playingSince === null) return;
    const now = Date.now();
    this.trackPlayed += ((now - this.playingSince) / 1000) * this.store.playbackRate;
    this.playingSince = now;
  }

  // A track was heard unless its clock stayed short of FROM and it played
  // about none: when in doubt, it was heard.
  private heard(): boolean {
    this.countPlayed();
    return this.trackPeak >= QURAN_HEARD.FROM || this.trackPlayed >= QURAN_HEARD.NONE;
  }

  // The audio cannot sound: the play ends with the failure, rather than run
  // through its queue or its rounds unheard. A reader play retries from the
  // ayah given, a Repeat from its round.
  private async failUnheard(index: number): Promise<void> {
    const item = this.items[index];
    const queue = this.store.queue;
    const run = this.repeatRun;
    const round = this.store.repeat?.round;
    log.w("Player", `track ${item.surah}:${item.ayah} ended unheard`);
    const reader =
      queue && queue.kind !== QURAN_QUEUE_KIND.SURAH
        ? {
            queue: queue.kind,
            recitationId: queue.recitationId,
            replay: () =>
              run && round !== undefined
                ? this.startRepeat({ choice: run.choice, plan: run.plan, round })
                : this.playAyahRange(queue.kind, item.surah, item.ayah, queue.toAyah),
          }
        : undefined;
    await this.failSurah(item.surah, playErrorOf(item.url), this.buildToken, reader);
  }

  private onState(state: AudioState, cause?: AudioCause): void {
    if (!this.loaded) return;
    log.i("Player", `state=${state} cause=${cause ?? "?"}`);
    this.countPlayed();
    if (state !== AUDIO_STATE.PLAYING) this.playingSince = null;
    else this.playingSince ??= Date.now();
    const sounding = state === AUDIO_STATE.PLAYING || state === AUDIO_STATE.BUFFERING;
    playbackTimer.playing(AUDIO_OWNER.QURAN, sounding);
    if (state === AUDIO_STATE.PLAYING) {
      this.reachedPlaying = true;
      this.outsideStep = null;
      const { playerState, playbackRate } = this.store;
      // The live clock counts from the last sample; a resume starts it again.
      if (playerState !== QURAN_PLAYER_STATE.PLAYING) {
        useQuranAudioStore.setState({
          positionUpdatedAt: Date.now(),
          positionRate: playbackRate,
          syntheticResume: true,
        });
      }
      this.store.setPlayerState(QURAN_PLAYER_STATE.PLAYING);
    } else if (state === AUDIO_STATE.BUFFERING) {
      // Keep the spinner up while the stream buffers, until audio actually plays.
      this.store.setPlayerState(QURAN_PLAYER_STATE.LOADING);
    } else if (state === AUDIO_STATE.PAUSED && cause === AUDIO_CAUSE.END && this.reachedPlaying) {
      this.pausedAtEnd();
    } else if (state === AUDIO_STATE.PAUSED) {
      this.store.setPlayerState(QURAN_PLAYER_STATE.PAUSED);
    } else if (state === AUDIO_STATE.STOPPED && !this.userStopping) {
      // The queue reached its end (last surah / last ayah). Other stops are an
      // error or interruption — surface them as a pause, not an end.
      if (cause === AUDIO_CAUSE.END) {
        // An end before ever playing is the replaced playlist's late stop
        // (Android), not this session's end, unless this queue moved on to
        // its last track. The end carries no queue, so a single ayah that
        // never played stays unfailed here.
        const movedToLast = this.items.length > 1 && this.at === this.items.length - 1;
        if (!this.reachedPlaying && !movedToLast) {
          log.w("Player", "ignoring stale end before playback started");
          return;
        }
        // The last track is judged once, on its own.
        if (this.at !== null && !this.heard()) {
          void this.failUnheard(this.unheardFrom ?? this.at);
          return;
        }
        playbackTimer.itemEnded(AUDIO_OWNER.QURAN);
        void this.teardown();
      } else if (cause === AUDIO_CAUSE.ERROR && this.loadedToken !== this.buildToken) {
        // An older queue's error, arriving while a newer play loads.
        log.w("Player", "ignoring stale error from a replaced play");
      } else if (cause === AUDIO_CAUSE.ERROR && this.outsideStep !== null) {
        void this.failOutsideMove(this.outsideStep);
      } else if (cause === AUDIO_CAUSE.ERROR && this.isSurahPlaylist && !this.reachedPlaying) {
        // A surah that never sounded cannot play; one that did pauses below.
        const surah = this.store.currentSurah ?? 1;
        log.w("Player", `surah ${surah} failed to play`);
        void this.failSurah(surah, playErrorOf(this.items[surah - 1]?.url ?? ""), this.buildToken);
      } else {
        log.w("Player", `unexpected stop (${cause ?? "unknown"})`);
        this.store.setPlayerState(QURAN_PLAYER_STATE.PAUSED);
      }
    }
  }

  // The player paused at the end of the track the timer waited on. The surah
  // reads as played to its end; a queue's last track, or STOP mode, ends the
  // session as that end would have.
  private pausedAtEnd(): void {
    // The player reports the pause more than once; the end counts once.
    if (this.endPaused) return;
    this.endPaused = true;
    const { duration, playbackRate } = this.store;
    this.store.setProgress(duration, duration, Date.now(), playbackRate);
    this.store.setPlayerState(QURAN_PLAYER_STATE.PAUSED);
    playbackTimer.itemEnded(AUDIO_OWNER.QURAN);
    if (this.onLastItem || this.store.listenMode === QURAN_LISTEN_MODE.STOP) void this.stop();
  }

  // The surah a lock screen or headset moved to failed before it sounded.
  // Offline, an unsaved surah plays the nearest saved one that way, as the
  // app's own step does; otherwise it fails as any surah that never sounded.
  private async failOutsideMove(step: SurahStep): Promise<void> {
    this.outsideStep = null;
    const token = this.buildToken;
    const surah = this.store.currentSurah ?? 1;
    const errorOf = (n: number) => playErrorOf(this.items[n - 1]?.url ?? "");
    const saved = (n: number) => errorOf(n) === QURAN_PLAY_ERROR.DOWNLOAD;
    const target =
      errorOf(surah) === QURAN_PLAY_ERROR.STREAM ? adjacentSurah(surah, step, saved) : null;
    const offline = target !== null && (await readOffline());
    if (token !== this.buildToken) return;
    if (offline && target !== null) {
      log.w("Player", `surah ${surah} cannot stream offline; playing saved surah ${target}`);
      await this.playSurah(target);
      return;
    }
    log.w("Player", `surah ${surah}, moved to from outside, failed to play`);
    await this.failSurah(surah, errorOf(surah), token);
  }

  // Ends the session for a stop or another owner: any play or failure still
  // pending belongs to it, and is dropped.
  private endSession(): Promise<void> {
    return this.teardown(++this.buildToken);
  }

  // Clears the queue at once; the store and the player are let go after the
  // delete only if no newer play started in the meantime.
  private async teardown(token = this.buildToken): Promise<void> {
    this.startAt = null;
    this.endPaused = false;
    this.repeatRun = null;
    this.at = null;
    this.trackEnded = false;
    this.trackPeak = 0;
    this.trackPlayed = 0;
    this.playingSince = null;
    this.reportedAt = 0;
    this.unheardInRow = 0;
    this.unheardFrom = null;
    this.loaded = false;
    this.outsideStep = null;
    this.items = [];
    this.surahPlaylistReciter = null;
    this.isSurahPlaylist = false;
    // The sound comes back while this session still holds the player.
    await playbackTimer.released(AUDIO_OWNER.QURAN);
    await this.channel.clear().catch(() => {});
    if (token !== this.buildToken) return;
    this.store.resetPlayback();
    this.channel.release();
  }
}

// A Repeat to play from its round, and the queue it plays.
type RepeatStart = { choice: RepeatChoice; plan: RepeatQueue; round: number };
type RepeatRun = RepeatStart & RepeatTracks;

// Whether more rounds follow the one that plays; until stopped, always.
const roundsLeft = (repeat: QuranRepeatRound | null) =>
  repeat !== null && (repeat.rounds === null || repeat.round < repeat.rounds);

const waitsForSurahEnd = (timer: PlaybackTimer | null) => timer?.kind === TIMER_KIND.ITEM_END;

export const quranAudioPlayer = QuranAudioPlayer.getInstance();

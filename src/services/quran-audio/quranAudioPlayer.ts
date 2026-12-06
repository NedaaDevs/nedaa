import { TrackPlayer, PlayerQueue } from "react-native-nitro-player";
import type { TrackItem, TrackPlayerState, Reason, RepeatMode } from "react-native-nitro-player";

import { nitroSession, NITRO_STATE, NITRO_REASON } from "@/services/audio/nitroSession";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { useQuranStore } from "@/stores/quran";
import { SURAH_NAMES } from "@/constants/Quran";
import { QuranContentDB } from "@/services/quran-content-db";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { trackPlay } from "@/services/quran-audio/playStats";
import { isNaturalTrackEnd } from "@/services/quran-audio/trackEndDetection";
import { QuranManifestService } from "@/services/quran-manifest";
import {
  remoteAyahUrl,
  remoteSurahUrl,
  buildAyahRange,
} from "@/services/quran-audio/quranAudioUrl";
import { QURAN_PLAY_ERROR } from "@/constants/QuranListen";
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
import { localizedSurahName } from "@/utils/surahName";
import { adjacentSurah, playErrorOf, SURAH_COUNT } from "@/utils/surahStep";
import { resolveNowPlayingArtwork } from "@/utils/nowPlayingArtwork";
import { getUserAgent } from "@/utils/userAgent";
import { AppLogger } from "@/utils/appLogger";
import i18n from "@/localization/i18n";

const log = AppLogger.create("quran-audio");

// Two playback shapes share one nitro player:
//  - Listen (gapless): one playlist of all 114 surah files, so the OS lock-screen
//    next/previous move between surahs natively and upcoming surahs prebuffer.
//    Rebuilt only when the reciter changes; switching surah is a native skip.
//  - Reader (per-ayah): a single-surah queue of ayah files.
// Each track change records which surah/ayah is now sounding as currentAyah.
class QuranAudioPlayer {
  private static instance: QuranAudioPlayer;
  private initialized = false;
  private playlistId: string | null = null;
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
  // Sleep timer: a pending duration timeout, and/or a one-shot "stop at the end
  // of the current surah" flag.
  private sleepTimerId: ReturnType<typeof setTimeout> | null = null;
  private stopAtSurahEnd = false;
  // Furthest progress reached on the currently sounding track, used to tell a
  // natural end from a user skip (see isNaturalTrackEnd). Reset on every track
  // change, on a seek, and on every load.
  private peakPosition = 0;
  private peakDuration = 0;

  static getInstance(): QuranAudioPlayer {
    if (!QuranAudioPlayer.instance) QuranAudioPlayer.instance = new QuranAudioPlayer();
    return QuranAudioPlayer.instance;
  }

  private get store() {
    return useQuranAudioStore.getState();
  }

  private async initialize(): Promise<void> {
    if (this.initialized) return;
    nitroSession.register("quran", {
      onChangeTrack: (track, reason) => this.onChangeTrack(track, reason),
      onPlaybackStateChange: (state, reason) => this.onPlaybackStateChange(state, reason),
      onProgress: (position, duration, seeked) => {
        // Drop stale progress from a replaced playlist (see reachedPlaying).
        if (!this.reachedPlaying) return;
        log.d("Progress", `pos=${position.toFixed(1)}s dur=${duration.toFixed(1)}s`);
        // A seek redefines the trail: jumping back from the tail must not leave a
        // peak behind that would read a later skip as a natural end.
        if (seeked || position >= this.peakPosition) {
          this.peakPosition = position;
          this.peakDuration = duration;
        }
        this.store.setProgress(position, duration, Date.now());
      },
      onEvict: () => this.endSession(),
      onOtherAcquire: () => this.store.setPlayError(null),
    });
    await nitroSession.ensureStarted();
    this.initialized = true;
  }

  // Track ids are `t<index>`, assigned in queue order at build time.
  private indexOf(track: TrackItem): number {
    return Number(track.id.slice(1));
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
  // queue in the reader ("Playlist"). An armed surah-end sleep timer suppresses
  // repeat so the surah actually ends. Every other mode plays through.
  private async applyRepeatMode(): Promise<void> {
    let repeat: RepeatMode = "off";
    if (!this.stopAtSurahEnd && this.store.listenMode === QURAN_LISTEN_MODE.REPEAT_SURAH) {
      repeat = this.isSurahPlaylist ? "track" : "Playlist";
    }
    await TrackPlayer.setRepeatMode(repeat);
  }

  // Change the listen mode and, if a queue is loaded, re-apply it to the running
  // player so switching the mode mid-playback takes effect immediately.
  async setListenMode(mode: QuranListenMode): Promise<void> {
    this.store.setListenMode(mode);
    if (this.playlistId) await this.applyRepeatMode();
  }

  private clearSleepTimer(): void {
    if (this.sleepTimerId) clearTimeout(this.sleepTimerId);
    this.sleepTimerId = null;
    this.stopAtSurahEnd = false;
  }

  // Clear any sleep timer and restore the listen mode's repeat behavior.
  async setSleepOff(): Promise<void> {
    this.clearSleepTimer();
    this.store.setSleepTimer(null, null, false);
    if (this.playlistId) await this.applyRepeatMode();
  }

  // Stop when the current surah finishes (overriding advance/repeat this once).
  async setSleepAtSurahEnd(): Promise<void> {
    this.clearSleepTimer();
    this.stopAtSurahEnd = true;
    this.store.setSleepTimer(null, null, true);
    if (this.playlistId) await this.applyRepeatMode();
  }

  // Stop after `minutes`, regardless of what is playing at that moment.
  async setSleepAfter(minutes: number): Promise<void> {
    this.clearSleepTimer();
    this.sleepTimerId = setTimeout(() => void this.stop(), minutes * 60_000);
    this.store.setSleepTimer(Date.now() + minutes * 60_000, minutes, false);
    if (this.playlistId) await this.applyRepeatMode();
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

  // Plays a surah in the given voice, or else the chosen one, resolved here.
  async playSurah(surah: number, recitation?: QuranRecitation | null): Promise<void> {
    // Re-tapping the same surah with the same reciter resumes rather than
    // restarting; a reciter change falls through to a rebuild. Compare against
    // the RESOLVED recitation (mirrors the rebuild path below) since the stored
    // preference may not be surah-granular and gets substituted.
    const resolvedRecitation = recitation ?? (await this.resolveListenRecitation());
    if (
      surah === this.store.currentSurah &&
      this.playlistId !== null &&
      this.isSurahPlaylist &&
      this.surahPlaylistReciter === resolvedRecitation?.id &&
      this.store.playerState !== QURAN_PLAYER_STATE.IDLE
    ) {
      if (this.store.playerState === QURAN_PLAYER_STATE.PAUSED) await this.resume();
      return;
    }

    const token = ++this.buildToken;
    this.reachedPlaying = false;
    this.peakPosition = 0;
    this.peakDuration = 0;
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
      await this.initialize();
      await nitroSession.acquire("quran");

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
        this.playlistId !== null &&
        this.surahPlaylistReciter === recitation.id &&
        // A surah saved or deleted since changes which tracks are local files.
        this.surahPlaylistRevision === useQuranDownloadStore.getState().revision;

      if (!reuse) {
        // Read before the file paths, so a save mid-build counts as a change.
        const revision = useQuranDownloadStore.getState().revision;
        const reciter = await quranReciterRegistry.reciterOf(recitation.id);
        const artist = reciter ? quranReciterRegistry.localizedName(reciter, i18n.language) : "";
        const artwork = resolveNowPlayingArtwork();
        const items: QuranQueueItem[] = [];
        const tracks: TrackItem[] = [];
        for (let n = 1; n <= SURAH_COUNT; n++) {
          // Prefer a downloaded file; fall back to streaming from the CDN.
          const url =
            quranAudioDownload.getSurahFilePath(recitation.id, n, recitation.fileFormat) ??
            remoteSurahUrl(manifest.baseUrl, recitation, n);
          items.push({ surah: n, ayah: 1, url });
          tracks.push({
            id: `t${n - 1}`,
            title: localizedSurahName(n),
            artist,
            album: "",
            duration: 0,
            url,
            artwork,
          });
        }

        // A newer play superseded us while resolving; it owns the player now.
        if (token !== this.buildToken) return;

        if (this.playlistId) await PlayerQueue.deletePlaylist(this.playlistId).catch(() => {});
        const pid = await PlayerQueue.createPlaylist("quran-surahs");
        await PlayerQueue.addTracksToPlaylist(pid, tracks);
        if (token !== this.buildToken) {
          await PlayerQueue.deletePlaylist(pid).catch(() => {});
          return;
        }
        this.items = items;
        this.playlistId = pid;
        this.surahPlaylistReciter = recitation.id;
        this.surahPlaylistRevision = revision;
        this.isSurahPlaylist = true;
        await PlayerQueue.loadPlaylist(pid, surah - 1);
      } else {
        if (token !== this.buildToken) return;
        await TrackPlayer.skipToIndex(surah - 1);
      }

      if (token !== this.buildToken) return;
      this.loadedToken = token;
      this.store.setCurrentAyah(surah, 1);
      this.store.setFromDevice(
        playErrorOf(this.items[surah - 1].url) === QURAN_PLAY_ERROR.DOWNLOAD
      );
      await this.applyRepeatMode();
      await TrackPlayer.play();
    } catch (error) {
      log.e("Player", "playSurah failed", error as Error);
      if (token === this.buildToken) await this.failSurah(surah, QURAN_PLAY_ERROR.STREAM, token);
    }
  }

  // Plays the failed surah again, from a fresh playlist.
  async retry(): Promise<void> {
    const surah = this.store.playError?.surah;
    if (surah) await this.playSurah(surah);
  }

  // The surah a step from `from` reaches, or null; offline, only one saved
  // in the voice the step plays. The steps and their disabled state use it.
  // A render passes the download revision, so a save or delete re-reads it.
  stepTarget(
    from: number,
    step: 1 | -1,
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
    step: 1 | -1,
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
  // play has started since.
  private async failSurah(surah: number, kind: QuranPlayError, token: number): Promise<void> {
    await this.teardown(token);
    if (token === this.buildToken) this.store.setPlayError({ surah, kind });
  }

  // Build a per-ayah queue [fromAyah..toAyah] within one surah (reader path),
  // preferring downloaded files.
  private async playAyahRange(
    kind: QuranQueueKind,
    surah: number,
    fromAyah: number,
    toAyah: number
  ): Promise<void> {
    const token = ++this.buildToken;
    this.reachedPlaying = false;
    this.peakPosition = 0;
    this.peakDuration = 0;
    this.store.setPlayError(null);
    this.store.setFromDevice(false);
    this.store.setCurrentAyah(surah, fromAyah);
    this.store.setPlayerState(QURAN_PLAYER_STATE.LOADING);

    try {
      await this.initialize();
      await nitroSession.acquire("quran");

      const recitation = await this.resolveReaderRecitation();
      const manifest = await QuranManifestService.fetchManifest();
      if (!recitation || !manifest) {
        log.w("Player", "no recitation or manifest");
        await this.teardown();
        return;
      }

      let items: QuranQueueItem[];
      if (recitation.granularity === QURAN_GRANULARITY.SURAH) {
        items = [{ surah, ayah: 1, url: remoteSurahUrl(manifest.baseUrl, recitation, surah) }];
      } else {
        items = buildAyahRange(surah, fromAyah, toAyah, (s, a) =>
          remoteAyahUrl(manifest.baseUrl, recitation, s, a)
        );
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
        `ayah ${surah}:${fromAyah}-${toAyah} tracks=${items.length} local=${localCount} remote=${items.length - localCount} first=${items[0]?.url.slice(0, 64)}`
      );

      const title = SURAH_NAMES[surah] ?? `${surah}`;
      const reciter = await quranReciterRegistry.reciterOf(recitation.id);
      const artist = reciter ? quranReciterRegistry.localizedName(reciter, i18n.language) : "";
      const artwork = resolveNowPlayingArtwork();
      const tracks: TrackItem[] = items.map((item, i) => ({
        id: `t${i}`,
        title,
        artist,
        album: "",
        duration: 0,
        url: item.url,
        artwork,
      }));

      if (token !== this.buildToken) return;

      if (this.playlistId) await PlayerQueue.deletePlaylist(this.playlistId).catch(() => {});
      const pid = await PlayerQueue.createPlaylist(`quran-${surah}-${fromAyah}`);
      await PlayerQueue.addTracksToPlaylist(pid, tracks);
      await PlayerQueue.loadPlaylist(pid);

      if (token !== this.buildToken) {
        await PlayerQueue.deletePlaylist(pid).catch(() => {});
        return;
      }

      this.items = items;
      this.playlistId = pid;
      this.loadedToken = token;
      this.surahPlaylistReciter = null;
      this.isSurahPlaylist = false;
      this.store.setQueue({ kind, surah, fromAyah, toAyah, recitationId: recitation.id });
      this.store.setCurrentAyah(surah, fromAyah);
      await this.applyRepeatMode();
      await TrackPlayer.playSong("t0", pid);
      await TrackPlayer.play();
    } catch (error) {
      log.e("Player", "playAyahRange failed", error as Error);
      if (token === this.buildToken) await this.teardown();
    }
  }

  async playAyah(surah: number, ayah: number): Promise<void> {
    await this.playAyahRange(QURAN_QUEUE_KIND.AYAH, surah, ayah, ayah);
  }

  async playFromHere(surah: number, ayah: number): Promise<void> {
    const last = (await QuranContentDB.getSurah(surah))?.ayahCount ?? ayah;
    await this.playAyahRange(QURAN_QUEUE_KIND.FROM_HERE, surah, ayah, last);
  }

  async pause(): Promise<void> {
    await TrackPlayer.pause();
  }

  async resume(): Promise<void> {
    if (!this.playlistId) return;
    await TrackPlayer.play();
  }

  async seekTo(position: number): Promise<void> {
    if (!this.playlistId) return;
    // Reflect the new position immediately so the scrubber doesn't flash back to
    // the old spot before nitro's next (coarse) progress tick arrives.
    this.store.setProgress(position, this.store.duration, Date.now());
    this.peakPosition = position;
    this.peakDuration = this.store.duration;
    await TrackPlayer.seek(position);
  }

  async stop(): Promise<void> {
    this.userStopping = true;
    try {
      // A player that cannot pause still ends the session.
      await TrackPlayer.pause().catch(() => {});
      await this.endSession();
    } finally {
      this.userStopping = false;
    }
  }

  isActive(): boolean {
    return this.store.playerState !== QURAN_PLAYER_STATE.IDLE;
  }

  private onChangeTrack(track: TrackItem, reason?: Reason): void {
    if (!this.playlistId) return;
    const item = this.items[this.indexOf(track)];
    if (!item) return;
    const natural = isNaturalTrackEnd({
      reason,
      peakPosition: this.peakPosition,
      duration: this.peakDuration,
    });
    log.i(
      "Player",
      `track ${item.surah}:${item.ayah} reason=${reason ?? "?"} natural=${natural} peak=${this.peakPosition.toFixed(1)}/${this.peakDuration.toFixed(1)}s`
    );
    this.peakPosition = 0;
    this.peakDuration = 0;

    // A surah that finishes on its own auto-advances to the next track in the full
    // playlist. End the session there when STOP mode or a surah-end sleep timer
    // asks for it — before updating currentAyah, so the next surah's name never
    // flashes. A user-initiated skip still moves freely.
    if (
      this.isSurahPlaylist &&
      natural &&
      (this.stopAtSurahEnd || this.store.listenMode === QURAN_LISTEN_MODE.STOP)
    ) {
      void this.stop();
      return;
    }

    this.store.setCurrentAyah(item.surah, item.ayah);
    this.store.setFromDevice(playErrorOf(item.url) === QURAN_PLAY_ERROR.DOWNLOAD);
  }

  private onPlaybackStateChange(state: TrackPlayerState, reason?: Reason): void {
    if (!this.playlistId) return;
    log.i("Player", `state=${state} reason=${reason ?? "?"}`);
    if (state === NITRO_STATE.PLAYING) {
      this.reachedPlaying = true;
      const { playerState, position, duration } = this.store;
      // The live clock counts from the last sample; a resume starts it again.
      if (playerState !== QURAN_PLAYER_STATE.PLAYING) {
        this.store.setProgress(position, duration, Date.now());
      }
      this.store.setPlayerState(QURAN_PLAYER_STATE.PLAYING);
    } else if (state === NITRO_STATE.BUFFERING) {
      // Keep the spinner up while the stream buffers, until audio actually plays.
      this.store.setPlayerState(QURAN_PLAYER_STATE.LOADING);
    } else if (state === NITRO_STATE.PAUSED) {
      this.store.setPlayerState(QURAN_PLAYER_STATE.PAUSED);
    } else if (state === NITRO_STATE.STOPPED && !this.userStopping) {
      // The queue reached its end (last surah / last ayah). Other stops are an
      // error or interruption — surface them as a pause, not an end.
      if (reason === NITRO_REASON.END) {
        // An end before ever playing is the replaced playlist's late stop
        // (Android), not this session's end.
        if (!this.reachedPlaying) {
          log.w("Player", "ignoring stale end before playback started");
          return;
        }
        void this.teardown();
      } else if (reason === NITRO_REASON.ERROR && this.loadedToken !== this.buildToken) {
        // An older queue's error, arriving while a newer play loads.
        log.w("Player", "ignoring stale error from a replaced play");
      } else if (reason === NITRO_REASON.ERROR && this.isSurahPlaylist && !this.reachedPlaying) {
        // A surah that never sounded cannot play; one that did pauses below.
        const surah = this.store.currentSurah ?? 1;
        log.w("Player", `surah ${surah} failed to play`);
        void this.failSurah(surah, playErrorOf(this.items[surah - 1]?.url ?? ""), this.buildToken);
      } else {
        log.w("Player", `unexpected stop (${reason ?? "unknown"})`);
        this.store.setPlayerState(QURAN_PLAYER_STATE.PAUSED);
      }
    }
  }

  // Ends the session for a stop or another owner: any play or failure still
  // pending belongs to it, and is dropped.
  private endSession(): Promise<void> {
    return this.teardown(++this.buildToken);
  }

  // Clears the queue at once; the store and the player are let go after the
  // delete only if no newer play started in the meantime.
  private async teardown(token = this.buildToken): Promise<void> {
    this.clearSleepTimer();
    const pid = this.playlistId;
    this.playlistId = null;
    this.items = [];
    this.surahPlaylistReciter = null;
    this.isSurahPlaylist = false;
    if (pid) await PlayerQueue.deletePlaylist(pid).catch(() => {});
    if (token !== this.buildToken) return;
    this.store.resetPlayback();
    nitroSession.release("quran");
  }
}

export const quranAudioPlayer = QuranAudioPlayer.getInstance();

import { act, renderHook } from "@testing-library/react-native";

import { EngineMushaf, RecitedPlace } from "@/enums/quranReader";
import { useRecitationFollow } from "@/hooks/useRecitationFollow";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { playState } from "@/test-helpers/quranRecitation";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND, type QuranQueueKind } from "@/types/quran-audio";
import type { PageIndex } from "@/utils/mushafAddress";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

// Page 2: 2:1-5; page 3: 2:6-16; page 4: 2:17-24.
const index: PageIndex = {
  mushaf: EngineMushaf.MADINAH_1441,
  pageOf: (surah, ayah) => {
    if (surah !== 2) return null;
    if (ayah <= 5) return 2;
    return ayah <= 16 ? 3 : 4;
  },
  firstAyahOn: () => null,
  ayahsOn: () => [],
};

const OTHER_RECITER = "husary-murattal";
const FIRST_RECITER = useQuranAudioStore.getState().readerRecitationId;

type Mount = { page?: number; spread?: boolean; enabled?: boolean };

const mount = async ({ page = 2, spread = false, enabled = true }: Mount) => {
  const onFollow = jest.fn();
  type Props = {
    page: number;
    held: boolean;
    onFollow: (page: number) => void;
    spread: boolean;
    enabled: boolean;
    turnsPages: boolean;
  };
  const hook = await renderHook((props: Props) => useRecitationFollow({ ...props, index }), {
    initialProps: { page, held: false, onFollow, spread, enabled, turnsPages: true },
  });
  let wide = spread;
  let on = enabled;
  let turning = true;
  let shown = page;
  let held = false;
  let follower = onFollow;
  const calls: number[] = [];
  // Turns asked of a handler the body has since replaced.
  const stale: number[] = [];
  let landed = 0;
  onFollow.mockImplementation((to: number) => calls.push(to));

  const steps = {
    // A new play, as the player makes it: the ayah and LOADING at once, then
    // a new queue once the reciter's files resolve.
    play: async (fromAyah: number, kind: QuranQueueKind = QURAN_QUEUE_KIND.FROM_HERE) => {
      await steps.request(fromAyah);
      await steps.install(fromAyah, kind);
    },
    // The reader presses play: the ayah and LOADING, before any queue.
    request: (fromAyah: number) =>
      act(async () =>
        useQuranAudioStore.setState({
          currentSurah: 2,
          currentAyah: fromAyah,
          playerState: QURAN_PLAYER_STATE.LOADING,
        })
      ),
    // The requested play's queue arrives and its first ayah starts.
    install: (fromAyah: number, kind: QuranQueueKind = QURAN_QUEUE_KIND.FROM_HERE) =>
      act(async () => useQuranAudioStore.setState(playState({ surah: 2, fromAyah, kind }))),
    // The queue arrives while the player still loads its first ayah.
    installLoading: (fromAyah: number) =>
      act(async () =>
        useQuranAudioStore.setState(
          playState({ surah: 2, fromAyah, state: QURAN_PLAYER_STATE.LOADING })
        )
      ),
    // The stream stalls mid-play; the player shows LOADING until it sounds.
    buffer: () =>
      act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.LOADING })),
    // Another reciter picked mid-play: a new play from the ayah in hand.
    changeReciter: async () => {
      useQuranAudioStore.setState({ readerRecitationId: OTHER_RECITER });
      await steps.play(useQuranAudioStore.getState().currentAyah ?? 1);
    },
    // The same play moves on to a later ayah.
    reach: (ayah: number) => act(async () => useQuranAudioStore.setState({ currentAyah: ayah })),
    pause: () =>
      act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PAUSED })),
    stop: () => act(async () => useQuranAudioStore.getState().resetPlayback()),
    // The reader turns: the follow hears of it, and the page arrives a render
    // later, as the stored page catches up.
    turn: async (next: number) => {
      await act(async () => hook.result.current.turned(next));
      shown = next;
      await act(async () =>
        hook.rerender({
          page: next,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        })
      );
    },
    // The page moves with no turn told: search, the index, a bookmark.
    jump: async (next: number) => {
      shown = next;
      await act(async () =>
        hook.rerender({
          page: next,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        })
      );
    },
    // The page a follow asked for arrives, the oldest first.
    land: async () => {
      const next = calls[landed++];
      if (next == null) throw new Error("No follow to land");
      await steps.jump(next);
    },
    // The reader's body renders again around the hook, as a view change does.
    rerender: () =>
      act(async () => {
        follower.mockImplementation((to: number) => stale.push(to));
        follower = jest.fn((to: number) => calls.push(to));
        await hook.rerender({
          page: shown,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        });
      }),
    locate: () => act(async () => hook.result.current.locate()),
    // The queue arrives in the same render as a page the reader jumped to.
    installOnJump: (fromAyah: number, next: number) =>
      act(async () => {
        useQuranAudioStore.setState(playState({ surah: 2, fromAyah }));
        shown = next;
        await hook.rerender({
          page: next,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        });
      }),
    // The band's view comes back in the same render as a page jumped to.
    enableOnJump: (next: number) =>
      act(async () => {
        on = true;
        shown = next;
        await hook.rerender({
          page: next,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        });
      }),
    // The reader's switch for turning pages with the recitation.
    turnPages: async (value: boolean) => {
      turning = value;
      await act(async () =>
        hook.rerender({
          page: shown,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        })
      );
    },
    // The device turns: one page, or the spread that holds it.
    rotate: async (toSpread: boolean) => {
      wide = toSpread;
      await act(async () =>
        hook.rerender({
          page: shown,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        })
      );
    },
    // A view without the band, such as the text view, turns the follow off.
    enable: async (enabledNow: boolean) => {
      on = enabledNow;
      await act(async () =>
        hook.rerender({
          page: shown,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        })
      );
    },
    // The reader's finger or its coast starts or stops moving the Continuous
    // column; the body holds the follow as it does for a sheet.
    column: (moving: boolean) => steps.sheet(moving),
    // An ayah's sheet opens on the page, or closes.
    sheet: async (open: boolean) => {
      held = open;
      await act(async () =>
        hook.rerender({
          page: shown,
          held,
          onFollow: follower,
          spread: wide,
          enabled: on,
          turnsPages: turning,
        })
      );
    },
  };
  return { hook, calls, stale, steps };
};

type Steps = Awaited<ReturnType<typeof mount>>["steps"];

type Case = {
  name: string;
  mount?: Mount;
  run: (s: Steps) => Promise<unknown>;
  follows: number[];
  away: boolean;
  // Turns the replaced handler was asked for, where a case replaces it.
  stale?: number[];
  // Where the recited ayah sits against the pages in view, once the case ends.
  place?: RecitedPlace;
};

const CASES: Case[] = [
  {
    name: "never turns the page while the reader keeps pages still",
    run: async (s) => {
      await s.turnPages(false);
      await s.play(3);
      await s.reach(6);
      await s.reach(17);
    },
    follows: [],
    away: false,
  },
  {
    name: "offers no way back while the reader keeps pages still",
    run: async (s) => {
      await s.play(6);
      await s.land();
      await s.turnPages(false);
      await s.turn(2);
    },
    follows: [3],
    away: false,
  },
  {
    name: "drops the way back at once when the reader keeps pages still while away",
    run: async (s) => {
      await s.play(6);
      await s.land();
      await s.turn(2);
      await s.turnPages(false);
    },
    follows: [3],
    away: false,
  },
  {
    name: "turns to the recitation once the reader lets pages turn again",
    run: async (s) => {
      await s.turnPages(false);
      await s.play(6);
      await s.turn(4);
      await s.turnPages(true);
    },
    follows: [3],
    away: false,
  },
  {
    name: "stays away after a turn to a spread that does not show the recited page",
    mount: { page: 4 },
    run: async (s) => {
      await s.play(17);
      await s.turn(2);
      await s.rotate(true);
    },
    follows: [],
    away: true,
  },
  {
    name: "follows on after a view without the band and straight back, with no move",
    run: async (s) => {
      await s.play(3);
      await s.enable(false);
      await s.enable(true);
      await s.reach(6);
    },
    follows: [3],
    away: false,
  },
  {
    name: "follows a new play started while a view without the band shows",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.enable(false);
      await s.play(6);
      await s.enable(true);
    },
    follows: [3],
    away: false,
  },
  {
    name: "turns from a single page to the next page the recitation starts on",
    mount: { page: 3 },
    run: async (s) => {
      await s.play(17);
    },
    follows: [4],
    away: false,
  },
  {
    name: "stays on a page the reader jumps to as the queue arrives",
    run: async (s) => {
      await s.request(6);
      await s.installOnJump(6, 4);
    },
    follows: [],
    away: true,
  },
  {
    name: "stays on a page jumped to as the band's view returns with a new play",
    run: async (s) => {
      await s.enable(false);
      await s.play(6);
      await s.enableOnJump(4);
    },
    follows: [],
    away: true,
  },
  {
    name: "follows again once a turn to the spread shows the recited page",
    mount: { page: 4 },
    run: async (s) => {
      await s.play(17);
      await s.turn(3);
      await s.rotate(true);
    },
    follows: [],
    away: false,
  },
  {
    name: "keeps a turn away made while a view without the band shows",
    run: async (s) => {
      await s.play(3);
      await s.enable(false);
      await s.turn(3);
      await s.enable(true);
    },
    follows: [],
    away: true,
  },
  {
    name: "turns to the page the recitation moves onto",
    run: async (s) => {
      await s.play(3);
      await s.reach(6);
    },
    follows: [3],
    away: false,
  },
  {
    name: "goes to the recited page when the recitation starts elsewhere",
    mount: { page: 4 },
    run: async (s) => s.play(2),
    follows: [2],
    away: false,
    stale: [],
  },
  {
    name: "stops turning once the reader turns away, and offers the way back",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.reach(6);
    },
    follows: [],
    away: true,
  },
  {
    name: "goes back to the recited page and follows it again",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.reach(6);
      await s.locate();
    },
    follows: [3],
    away: false,
  },
  {
    name: "goes to the recited page and keeps following it while pages turn",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.reach(6);
      await s.locate();
      await s.land();
      await s.reach(17);
    },
    follows: [3, 4],
    away: false,
    place: RecitedPlace.ELSEWHERE,
  },
  {
    name: "turns once to the recited page while the reader keeps pages still",
    run: async (s) => {
      await s.turnPages(false);
      await s.play(6);
      await s.locate();
      await s.land();
      await s.reach(17);
    },
    follows: [3],
    away: false,
    place: RecitedPlace.ELSEWHERE,
  },
  {
    name: "turns once to the recited page in a view without the band",
    mount: { page: 4, enabled: false },
    run: async (s) => {
      await s.play(6);
      await s.locate();
      await s.land();
      await s.reach(17);
    },
    follows: [3],
    away: false,
    place: RecitedPlace.ELSEWHERE,
  },
  {
    name: "holds still when the recited page is already in view",
    run: async (s) => {
      await s.play(3);
      await s.locate();
    },
    follows: [],
    away: false,
    place: RecitedPlace.SHOWN,
  },
  {
    name: "has no recited place while nothing plays",
    run: async (s) => s.locate(),
    follows: [],
    away: false,
    place: RecitedPlace.NONE,
  },
  {
    name: "follows again when the reader turns back onto the recited page",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.turn(2);
    },
    follows: [],
    away: false,
  },
  {
    name: "follows a new recitation after a stop",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.stop();
      await s.play(7);
    },
    follows: [3],
    away: false,
  },
  {
    name: "follows a new recitation started with no stop after the reader turned away",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.play(7);
    },
    follows: [3],
    away: false,
  },
  {
    name: "keeps the way back offered through a change of reciter",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.reach(6);
      await s.changeReciter();
    },
    follows: [],
    away: true,
  },
  {
    name: "follows a new play of the recited ayah by the same reciter",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.reach(6);
      await s.play(6);
    },
    follows: [3],
    away: false,
  },
  {
    name: "follows again once the recitation reaches the page on screen",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.reach(17);
    },
    follows: [],
    away: false,
  },
  {
    name: "keeps following through a change of reciter",
    run: async (s) => {
      await s.play(3);
      await s.changeReciter();
      await s.reach(6);
    },
    follows: [3],
    away: false,
  },
  {
    name: "keeps the way back offered through a pause",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.pause();
    },
    follows: [],
    away: true,
  },
  {
    name: "keeps its state when the reader's body renders again, as a view change does",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.rerender();
    },
    follows: [],
    away: true,
  },
  {
    name: "follows with the newest handler after the body renders again",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.rerender();
      await s.locate();
    },
    follows: [2],
    away: false,
    stale: [],
  },
  {
    name: "ignores the Listen screen's surah player",
    run: async (s) => s.play(6, QURAN_QUEUE_KIND.SURAH),
    follows: [],
    away: false,
  },
  {
    name: "keeps a spread still while the recitation is on its facing page",
    mount: { page: 3, spread: true },
    run: async (s) => s.play(17),
    follows: [],
    away: false,
  },
  {
    name: "counts a jump from search or the index as a turn away",
    run: async (s) => {
      await s.play(3);
      await s.jump(4);
      await s.reach(6);
    },
    follows: [],
    away: true,
  },
  {
    name: "follows again once a jump lands on the recited page",
    run: async (s) => {
      await s.play(3);
      await s.jump(4);
      await s.jump(2);
      await s.reach(6);
    },
    follows: [3],
    away: false,
  },
  {
    name: "keeps following when the page it turned to arrives",
    run: async (s) => {
      await s.play(6);
      await s.land();
      await s.reach(17);
    },
    follows: [3, 4],
    away: false,
  },
  {
    name: "keeps following when its turns arrive after the recitation moved on",
    run: async (s) => {
      await s.play(6);
      await s.reach(17);
      await s.land();
      await s.land();
    },
    follows: [3, 4],
    away: false,
  },
  {
    name: "stays away from a play the reader turned from while it loaded",
    run: async (s) => {
      await s.request(6);
      await s.turn(4);
      await s.install(6);
    },
    follows: [],
    away: true,
  },
  {
    name: "follows a play the reader turned away from and back to while it loaded",
    mount: { page: 3 },
    run: async (s) => {
      await s.request(6);
      await s.turn(4);
      await s.turn(3);
      await s.install(6);
    },
    follows: [],
    away: false,
  },
  {
    name: "follows a play pressed while the last one buffered after a turn",
    mount: { page: 3 },
    run: async (s) => {
      await s.play(6);
      await s.buffer();
      await s.turn(4);
      await s.request(2);
      await s.install(2);
    },
    follows: [2],
    away: false,
  },
  {
    name: "follows the next play once a turn while loading was spent",
    mount: { page: 3 },
    run: async (s) => {
      await s.request(6);
      await s.turn(4);
      await s.installLoading(6);
      await s.request(2);
      await s.install(2);
    },
    follows: [2],
    away: false,
  },
  {
    name: "stays away from a play the reader jumped from while it loaded",
    run: async (s) => {
      await s.request(6);
      await s.jump(4);
      await s.install(6);
    },
    follows: [],
    away: true,
  },
  {
    name: "follows a play pressed after the reader's turn",
    run: async (s) => {
      await s.turn(4);
      await s.play(2);
    },
    follows: [2],
    away: false,
  },
  {
    name: "holds its turn while an ayah's sheet is open on the page",
    run: async (s) => {
      await s.play(3);
      await s.sheet(true);
      await s.reach(6);
    },
    follows: [],
    away: false,
  },
  {
    name: "turns once to the recited page when the sheet closes",
    run: async (s) => {
      await s.play(3);
      await s.sheet(true);
      await s.reach(6);
      await s.reach(17);
      await s.sheet(false);
    },
    follows: [4],
    away: false,
  },
  {
    name: "does not turn when the sheet closes on the recited page",
    run: async (s) => {
      await s.play(3);
      await s.sheet(true);
      await s.reach(4);
      await s.sheet(false);
    },
    follows: [],
    away: false,
  },
  {
    name: "stays away after a sheet closes once the reader turned away",
    run: async (s) => {
      await s.play(3);
      await s.turn(4);
      await s.sheet(true);
      await s.reach(6);
      await s.sheet(false);
    },
    follows: [],
    away: true,
  },
  {
    name: "turns back with a repeat's next round, which keeps its queue",
    run: async (s) => {
      await s.play(4, QURAN_QUEUE_KIND.REPEAT);
      await s.reach(6);
      await s.land();
      await s.reach(4);
    },
    follows: [3, 2],
    away: false,
  },
  {
    name: "stays away through a repeat's next round once the reader turned away",
    run: async (s) => {
      await s.play(4, QURAN_QUEUE_KIND.REPEAT);
      await s.reach(6);
      await s.land();
      await s.turn(4);
      await s.reach(4);
    },
    follows: [3],
    away: true,
  },
  {
    name: "holds its turn while the reader's finger or coast moves the column",
    run: async (s) => {
      await s.play(3);
      await s.column(true);
      await s.reach(6);
    },
    follows: [],
    away: false,
  },
  {
    name: "goes on to the recited page once the column stops on the page it left",
    run: async (s) => {
      await s.play(3);
      await s.column(true);
      await s.reach(6);
      await s.column(false);
    },
    follows: [3],
    away: false,
  },
  {
    name: "counts a column moved onto another page as the reader moving away",
    run: async (s) => {
      await s.play(3);
      await s.column(true);
      await s.reach(17);
      await s.turn(3);
      await s.column(false);
    },
    follows: [],
    away: true,
    place: RecitedPlace.ELSEWHERE,
  },
  {
    name: "turns nothing for a tap, which starts and stops the column at once",
    run: async (s) => {
      await s.play(3);
      await s.column(true);
      await s.column(false);
    },
    follows: [],
    away: false,
  },
  {
    name: "does nothing while switched off",
    mount: { page: 4, enabled: false },
    run: async (s) => s.play(2),
    follows: [],
    away: false,
  },
];

beforeEach(() => {
  useQuranAudioStore.getState().resetPlayback();
  useQuranAudioStore.setState({ readerRecitationId: FIRST_RECITER });
});

describe("useRecitationFollow", () => {
  it.each(CASES)("$name", async ({ mount: options = {}, run, follows, away, stale, place }) => {
    const { hook, calls, stale: staleCalls, steps } = await mount(options);
    await run(steps);
    expect(calls).toEqual(follows);
    expect(hook.result.current.away).toBe(away);
    if (stale) expect(staleCalls).toEqual(stale);
    if (place) expect(hook.result.current.place).toBe(place);
  });

  it.each([
    ["turn with the recitation", true],
    ["keep still", false],
  ])("holds a locate while an ayah's sheet is open, where pages %s", async (_, turning) => {
    const { calls, steps } = await mount({});
    await steps.turnPages(turning);
    await steps.play(3);
    await steps.turn(4);
    await steps.reach(6);
    await steps.sheet(true);
    await steps.locate();
    expect(calls).toEqual([]);

    await steps.sheet(false);
    expect(calls).toEqual([3]);
  });
});

import { useEffect, useEffectEvent, useState } from "react";

import { RecitedPlace } from "@/enums/quranReader";
import { useRecitation } from "@/hooks/useRecitation";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE, type QuranQueueDescriptor } from "@/types/quran-audio";
import type { AyahRef, PageIndex } from "@/utils/mushafAddress";
import { followPageFor, shownPagesOf } from "@/utils/recitationFollow";

type FollowInputs = {
  // The engine page in hand.
  page: number;
  spread: boolean;
  index: PageIndex | null;
  enabled: boolean;
  // The reader lets the recitation turn pages; off, only the band moves.
  turnsPages?: boolean;
  // An ayah's sheet is open on the page.
  held?: boolean;
  // Turns the page for the recitation; not a turn by the reader.
  onFollow: (page: number) => void;
};

type Follow = {
  // The recitation plays on a page the reader turned away from.
  away: boolean;
  // Where the recited ayah sits against the pages in view.
  place: RecitedPlace;
  // Goes to the recited page; follows it again where pages turn with it.
  locate: () => void;
  // Tells the follow where the reader turned to.
  turned: (page: number) => void;
};

type Recited = { queue: QuranQueueDescriptor } & AyahRef;

const sameRecited = (r: Recited | null, queue: QuranQueueDescriptor, at: AyahRef) =>
  r != null && r.queue === queue && r.surah === at.surah && r.ayah === at.ayah;

// Another reciter picked mid-play carries the same recitation on from the ayah
// in hand; the reader's place holds through it. Any other new queue is a play.
const continues = (queue: QuranQueueDescriptor, r: Recited | null) =>
  r != null &&
  (r.queue === queue ||
    (r.queue.recitationId !== queue.recitationId &&
      r.surah === queue.surah &&
      r.ayah === queue.fromAyah));

// The page follows the reader's recitation until the reader turns away from
// it; turning back onto the recited page, or a new recitation, follows again.
export const useRecitationFollow = ({
  page,
  spread,
  index,
  enabled,
  turnsPages = true,
  held = false,
  onFollow,
}: FollowInputs): Follow => {
  const playing = useRecitation();
  const live = enabled && playing != null && index != null;
  // Each play sets a new queue, so its identity marks a session's start,
  // even when one play follows another with no stop between them.
  const queue = useQuranAudioStore((s) => s.queue);
  const loading = useQuranAudioStore((s) => s.playerState === QURAN_PLAYER_STATE.LOADING);
  const session = live ? queue : null;
  const [following, setFollowing] = useState(true);
  // The reader moved after pressing play and before its queue arrived.
  const [movedOn, setMovedOn] = useState(false);
  const [wasLoading, setWasLoading] = useState(loading);
  if (loading !== wasLoading) {
    setWasLoading(loading);
    if (loading) setMovedOn(false);
  }
  const [seen, setSeen] = useState(session);
  // Where the recitation last played; LOADING already holds a new play's ayah.
  const [recited, setRecited] = useState<Recited | null>(null);
  // Set when this render queues a change; React renders again at once.
  let stale = false;
  // A page the reader moved to arrived in this render; movedOn shows a move
  // only in the next.
  let movedNow = false;
  // A stall mid-play also shows LOADING; a turn then is not a turn from a play.
  const buffering =
    loading && session != null && playing != null && sameRecited(recited, session, playing);

  // The reader moved to a page: away unless the recitation is on it. A view
  // that turns the follow off still counts the move, so the away holds.
  const readerMoved = (next: number) => {
    if (loading && !buffering) setMovedOn(true);
    if (playing == null || index == null) return;
    const shown = shownPagesOf(next, spread);
    setFollowing(followPageFor({ playing, shown, index }) == null);
  };

  // Pages the follow asked for that have not arrived yet, oldest first.
  const [asked, setAsked] = useState<readonly number[]>([]);
  // A reader's turn arrives a render before its page; until the page moves,
  // the page turned to is the one on screen.
  const [heading, setHeading] = useState<number | null>(null);
  const [pageSeen, setPageSeen] = useState(page);
  if (page !== pageSeen) {
    stale = true;
    setPageSeen(page);
    setHeading(null);
    // A page neither turned to nor followed to is a jump: search, a bookmark.
    const arrived = asked.indexOf(page);
    movedNow = arrived < 0;
    setAsked(arrived < 0 ? [] : asked.slice(arrived + 1));
    if (arrived < 0 && page !== heading) readerMoved(page);
  }
  const onPage = heading ?? page;

  // A new play follows unless the reader moved off its page while it loaded;
  // a reader back on the recited page follows it. The install spends the move.
  if (session !== seen) {
    stale = true;
    setSeen(session);
    setMovedOn(false);
    if (session && index && !continues(session, recited)) {
      const shown = shownPagesOf(onPage, spread);
      const moved = movedOn || movedNow;
      setFollowing(!moved || followPageFor({ playing, shown, index }) == null);
    }
  }
  if (!queue && recited) setRecited(null);
  else if (session && playing && !loading && !sameRecited(recited, session, playing)) {
    setRecited({ queue: session, surah: playing.surah, ayah: playing.ayah });
  }

  // The recitation moving onto a page on screen ends the turn away, as does
  // a spread that brings its page on screen.
  const recitedPage = playing && index ? index.pageOf(playing.surah, playing.ayah) : null;
  const [lastSeen, setLastSeen] = useState({ recitedPage, spread });
  if (recitedPage !== lastSeen.recitedPage || spread !== lastSeen.spread) {
    stale = true;
    setLastSeen({ recitedPage, spread });
    const onScreen = recitedPage != null && shownPagesOf(onPage, spread).includes(recitedPage);
    if (live && !following && onScreen) setFollowing(true);
  }

  // Letting pages turn again goes to the recitation, as Back does.
  const [wasTurning, setWasTurning] = useState(turnsPages);
  if (turnsPages !== wasTurning) {
    stale = true;
    setWasTurning(turnsPages);
    if (turnsPages) setFollowing(true);
  }

  // An open sheet holds the turn: a turn would hide or unmount the page that
  // owns it. The band still moves; the turn comes once the sheet closes.
  const target =
    live && turnsPages && following && !held
      ? followPageFor({ playing, shown: shownPagesOf(onPage, spread), index })
      : null;
  // Asks only once this render's own updates have settled.
  if (!stale && target != null && asked.at(-1) !== target) setAsked([...asked, target]);
  else if (!live && asked.length > 0) setAsked([]);

  const follow = useEffectEvent((to: number) => onFollow(to));
  const next = asked.at(-1);
  useEffect(() => {
    if (next != null) follow(next);
  }, [next]);

  const turned = (to: number) => {
    setHeading(to);
    readerMoved(to);
  };

  const toRecited =
    playing && index
      ? followPageFor({ playing, shown: shownPagesOf(onPage, spread), index })
      : null;
  const place =
    playing == null || index == null
      ? RecitedPlace.NONE
      : toRecited == null
        ? RecitedPlace.SHOWN
        : RecitedPlace.ELSEWHERE;

  // A turn asked while a sheet holds the page waits for it to close.
  const [waiting, setWaiting] = useState(false);
  const [once, setOnce] = useState<{ to: number } | null>(null);
  if (waiting && !held) {
    setWaiting(false);
    if (toRecited != null) setOnce({ to: toRecited });
  }
  useEffect(() => {
    if (once) follow(once.to);
  }, [once]);

  // Where the page follows, following again turns it; elsewhere, one turn.
  const locate = () => {
    if (live && turnsPages) setFollowing(true);
    else if (toRecited != null && held) setWaiting(true);
    else if (toRecited != null) onFollow(toRecited);
  };

  return { away: live && turnsPages && !following, place, locate, turned };
};

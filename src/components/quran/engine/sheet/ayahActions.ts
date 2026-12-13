import { Bookmark, Check, Copy, Play, Share2, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useCopied } from "@/components/quran/engine/sheet/useCopied";
import { ReaderView } from "@/enums/quranReader";

export const AYAH_ACTION = {
  PLAY: "play",
  BOOKMARK: "bookmark",
  COPY: "copy",
  SHARE: "share",
} as const;
export type AyahAction = (typeof AYAH_ACTION)[keyof typeof AYAH_ACTION];

// What Play starts: the ayah alone, or the surah on from the ayah.
export const PLAY_SCOPE = { AYAH: "ayah", FROM_HERE: "fromHere" } as const;
export type PlayScope = (typeof PLAY_SCOPE)[keyof typeof PLAY_SCOPE];

// What Copy offers: the ayah, or a choice of the ayah or the pressed word.
export const COPY_SCOPE = { AYAH: "ayah", AYAH_OR_WORD: "ayahOrWord" } as const;
export type CopyScope = (typeof COPY_SCOPE)[keyof typeof COPY_SCOPE];

type ViewChoice = { play: PlayScope; copy: CopyScope };

// Where the two views differ, by name; the actions themselves are shared.
export const VIEW_ACTIONS = {
  [ReaderView.FULL]: { play: PLAY_SCOPE.AYAH, copy: COPY_SCOPE.AYAH_OR_WORD },
  [ReaderView.SIMPLE]: { play: PLAY_SCOPE.FROM_HERE, copy: COPY_SCOPE.AYAH },
} as const satisfies Record<ReaderView, ViewChoice>;

type AyahActionSpec = {
  id: AyahAction;
  icon: LucideIcon;
  // Locale keys: the shown name, and the spoken one where it says more.
  label: string;
  spoken?: string;
  // Held until quran.db gives the text and page the action needs.
  needsReady: boolean;
};

const PLAY_LABEL = {
  [PLAY_SCOPE.AYAH]: { label: "common.play", spoken: "quran.listen.playAyah" },
  [PLAY_SCOPE.FROM_HERE]: { label: "quran.listen.playFromHere" },
} as const satisfies Record<PlayScope, Pick<AyahActionSpec, "label" | "spoken">>;

// The four actions an ayah sheet leads with, in order, for one view.
export const ayahActionsFor = (choice: ViewChoice): AyahActionSpec[] => [
  { id: AYAH_ACTION.PLAY, icon: Play, ...PLAY_LABEL[choice.play], needsReady: false },
  { id: AYAH_ACTION.BOOKMARK, icon: Bookmark, label: "quran.ayahSheet.bookmark", needsReady: true },
  { id: AYAH_ACTION.COPY, icon: Copy, label: "quran.action.copy", needsReady: true },
  { id: AYAH_ACTION.SHARE, icon: Share2, label: "quran.action.share", needsReady: true },
];

export type AyahActionHandlers = {
  // False until quran.db gives the text and page these actions need.
  ready: boolean;
  onPlay: (scope: PlayScope) => void;
  onBookmark: () => void;
  // Each resolves true once the clipboard holds the text.
  onCopyAyah: () => Promise<boolean>;
  // Set only after a press on a word, in a view whose Copy offers the choice.
  onCopyWord?: (() => Promise<boolean>) | null;
  onShare: () => void;
};

export type AyahActionItem = {
  id: AyahAction;
  icon: LucideIcon;
  label: string;
  spoken: string;
  disabled: boolean;
  // Set on Copy while it opens the ayah-or-word choice.
  expanded?: boolean;
  onPress: () => void;
};

// The view's actions, ready to draw, with Copy's done state and word choice.
export const useAyahActions = (view: ReaderView, handlers: AyahActionHandlers) => {
  const { t } = useTranslation();
  const { copied, copyWith: copyNow } = useCopied();
  const [choosing, setChoosing] = useState(false);
  const choice = VIEW_ACTIONS[view];
  const copyWord = choice.copy === COPY_SCOPE.AYAH_OR_WORD ? (handlers.onCopyWord ?? null) : null;

  const copyWith = (copy: () => Promise<boolean>) => {
    setChoosing(false);
    return copyNow(copy);
  };
  const press: Record<AyahAction, () => void> = {
    [AYAH_ACTION.PLAY]: () => handlers.onPlay(choice.play),
    [AYAH_ACTION.BOOKMARK]: handlers.onBookmark,
    [AYAH_ACTION.COPY]: () =>
      copyWord ? setChoosing((open) => !open) : void copyWith(handlers.onCopyAyah),
    [AYAH_ACTION.SHARE]: handlers.onShare,
  };

  const items = ayahActionsFor(choice).map((spec): AyahActionItem => {
    const done = spec.id === AYAH_ACTION.COPY && copied;
    const label = t(done ? "quran.action.copied" : spec.label);
    return {
      id: spec.id,
      icon: done ? Check : spec.icon,
      label,
      spoken: done || !spec.spoken ? label : t(spec.spoken),
      disabled: spec.needsReady && !handlers.ready,
      expanded: spec.id === AYAH_ACTION.COPY && copyWord ? choosing : undefined,
      onPress: press[spec.id],
    };
  });

  return {
    items,
    // Said once a copy lands, for a reader who cannot see the icon change.
    status: copied ? t("quran.action.copied") : null,
    // The ayah-or-word choice, while Copy holds it open.
    chooser:
      choosing && copyWord
        ? {
            copyAyah: () => void copyWith(handlers.onCopyAyah),
            copyWord: () => void copyWith(copyWord),
          }
        : null,
  };
};

// The test id of an action's control, the same in both views.
export const ayahActionTestId = (id: AyahAction) => `ayah-action-${id}`;

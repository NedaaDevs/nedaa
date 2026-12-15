import { Bookmark, Check, Copy, Play, Share2, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useDoneMoment } from "@/components/quran/engine/sheet/useDoneMoment";
import type { PairAction } from "@/components/ui/button-pair";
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
  // Resolves true once the reader shares the ayah as text.
  onShareText: () => Promise<boolean>;
  // Opens the ayah as an image card.
  onShareImage: () => void;
};

export type AyahActionItem = {
  id: AyahAction;
  icon: LucideIcon;
  label: string;
  spoken: string;
  disabled: boolean;
  // Set on an action that opens a choice: whether the choice shows.
  expanded?: boolean;
  onPress: () => void;
};

// What an action shows for a moment once it lands.
const DONE_LABEL: Partial<Record<AyahAction, string>> = {
  [AYAH_ACTION.COPY]: "quran.action.copied",
  [AYAH_ACTION.SHARE]: "quran.action.shared",
};

// The two ways an action can go, drawn as one pair under the actions.
export type ActionChoice = { primary: PairAction; secondary: PairAction };

// The view's actions, ready to draw, with Copy's and Share's done states and
// the choice the open action offers.
export const useAyahActions = (view: ReaderView, handlers: AyahActionHandlers) => {
  const { t } = useTranslation();
  const copy = useDoneMoment();
  // Share's "Shared" lasts as long as Copy's "Copied".
  const share = useDoneMoment();
  // The action whose choice shows; one at a time.
  const [open, setOpen] = useState<AyahAction | null>(null);
  const choice = VIEW_ACTIONS[view];
  const copyWord = choice.copy === COPY_SCOPE.AYAH_OR_WORD ? (handlers.onCopyWord ?? null) : null;
  const choosesOn = (id: AyahAction) =>
    id === AYAH_ACTION.SHARE || (id === AYAH_ACTION.COPY && copyWord !== null);
  const toggle = (id: AyahAction) => setOpen((now) => (now === id ? null : id));
  const landed: Partial<Record<AyahAction, boolean>> = {
    [AYAH_ACTION.COPY]: copy.done,
    [AYAH_ACTION.SHARE]: share.done,
  };

  const copyWith = (write: () => Promise<boolean>) => {
    setOpen(null);
    return copy.doneWith(write);
  };
  const shareText = () => {
    setOpen(null);
    return share.doneWith(handlers.onShareText);
  };
  const shareImage = () => {
    setOpen(null);
    handlers.onShareImage();
  };
  const press: Record<AyahAction, () => void> = {
    [AYAH_ACTION.PLAY]: () => handlers.onPlay(choice.play),
    [AYAH_ACTION.BOOKMARK]: handlers.onBookmark,
    [AYAH_ACTION.COPY]: () =>
      copyWord ? toggle(AYAH_ACTION.COPY) : void copyWith(handlers.onCopyAyah),
    [AYAH_ACTION.SHARE]: () => toggle(AYAH_ACTION.SHARE),
  };

  const items = ayahActionsFor(choice).map((spec): AyahActionItem => {
    const doneLabel = landed[spec.id] ? DONE_LABEL[spec.id] : undefined;
    const label = t(doneLabel ?? spec.label);
    return {
      id: spec.id,
      icon: doneLabel ? Check : spec.icon,
      label,
      spoken: doneLabel || !spec.spoken ? label : t(spec.spoken),
      disabled: spec.needsReady && !handlers.ready,
      expanded: choosesOn(spec.id) ? open === spec.id : undefined,
      onPress: press[spec.id],
    };
  });

  const choices: Partial<Record<AyahAction, ActionChoice>> = {
    [AYAH_ACTION.COPY]: copyWord
      ? {
          primary: {
            label: t("quran.ayahSheet.copyAyah"),
            onPress: () => void copyWith(handlers.onCopyAyah),
          },
          secondary: {
            label: t("quran.ayahSheet.copyWord"),
            onPress: () => void copyWith(copyWord),
          },
        }
      : undefined,
    [AYAH_ACTION.SHARE]: {
      primary: { label: t("quran.share.styleText"), onPress: () => void shareText() },
      secondary: { label: t("quran.action.shareImage"), onPress: shareImage },
    },
  };

  return {
    items,
    // Said once a copy or a share lands, for a reader who cannot see the icon.
    status: copy.done ? t("quran.action.copied") : share.done ? t("quran.action.shared") : null,
    // The open action and its two ways, or null while none shows.
    chooser: open === null || !choices[open] ? null : { action: open, ...choices[open] },
  };
};

// The test id of an action's control, the same in both views.
export const ayahActionTestId = (id: AyahAction) => `ayah-action-${id}`;

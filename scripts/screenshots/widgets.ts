// Home-screen widgets, captured as iOS draws them: Springboard's own gallery
// adds each one, so the margins, corners and background are the system's.

export const WIDGET_SIZE = { SMALL: "Small", MEDIUM: "Medium", LARGE: "Large" } as const;

export type WidgetSize = (typeof WIDGET_SIZE)[keyof typeof WIDGET_SIZE];

type GalleryWidget = Readonly<{ id: string; title: string; sizes: readonly WidgetSize[] }>;

const { SMALL, MEDIUM, LARGE } = WIDGET_SIZE;

// The gallery's order is NedaaWidgetBundle's, then each widget's families.
// Titles are the English configurationDisplayName values.
export const IOS_HOME_WIDGETS: readonly GalleryWidget[] = [
  { id: "prayer-times", title: "Prayer Times", sizes: [SMALL, MEDIUM, LARGE] },
  { id: "qada-tracker", title: "Qada Tracker", sizes: [SMALL, MEDIUM, LARGE] },
  { id: "athkar-progress", title: "Athkar Progress", sizes: [SMALL, MEDIUM] },
  { id: "prayer-athkar", title: "Prayer & Athkar", sizes: [MEDIUM, LARGE] },
  { id: "suhoor-iftar", title: "Suhoor & Iftar", sizes: [SMALL] },
  { id: "ramadan-progress", title: "Ramadan Progress", sizes: [MEDIUM] },
  { id: "islamic-occasions", title: "Islamic Occasions", sizes: [SMALL, MEDIUM] },
];

/** One widget at one size, and the gallery page that offers it. */
export type WidgetShot = Readonly<{ id: string; page: number; title: string; size: WidgetSize }>;

export const widgetShots = (widgets: readonly GalleryWidget[]): WidgetShot[] =>
  widgets
    .flatMap(({ id, title, sizes }) =>
      sizes.map((size) => ({ id: `${id}-${size.toLowerCase()}`, title, size }))
    )
    .map((shot, page) => ({ ...shot, page }));

/** Where a widget shot goes under the raw folder, next to the app's shots. */
export const widgetFile = (
  shot: WidgetShot,
  where: { locale: string; theme: string; device: string }
): string => `ios/${where.locale}/${where.theme}/${where.device}/widget-${shot.id}.png`;

const widgetOf = (shot: WidgetShot) => shot.id.slice(0, shot.id.lastIndexOf("-"));

/** The shots `only` names, by widget id or shot id, in gallery order. */
export const pickWidgets = (
  shots: readonly WidgetShot[],
  only: readonly string[]
): WidgetShot[] => {
  if (only.length === 0) return [...shots];
  const known = new Set(shots.flatMap((shot) => [shot.id, widgetOf(shot)]));
  const unknown = only.filter((id) => !known.has(id));
  if (unknown.length > 0) throw new Error(`No widget is named ${unknown.join(", ")}`);
  return shots.filter((shot) => only.includes(shot.id) || only.includes(widgetOf(shot)));
};

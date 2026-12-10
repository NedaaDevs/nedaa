import { useEffect } from "react";
import { useRoute } from "expo-router";
import { create } from "zustand";

type HeldTitles = {
  /** Titles by route key, for screens whose name is the person's own. */
  titles: Readonly<Record<string, string>>;
  hold: (key: string, title: string) => void;
  drop: (key: string) => void;
};

export const useHeldTitles = create<HeldTitles>()((set) => ({
  titles: {},
  hold: (key, title) => set((s) => ({ titles: { ...s.titles, [key]: title } })),
  drop: (key) =>
    set((s) => {
      const { [key]: _dropped, ...titles } = s.titles;
      return { titles };
    }),
}));

/** Lets a back control above this screen name it by `title`, while it is open. */
export const useHoldBackTitle = (title: string | null) => {
  const { key } = useRoute();
  const hold = useHeldTitles((s) => s.hold);
  const drop = useHeldTitles((s) => s.drop);
  useEffect(() => {
    if (title === null) return;
    hold(key, title);
    return () => drop(key);
  }, [key, title, hold, drop]);
};

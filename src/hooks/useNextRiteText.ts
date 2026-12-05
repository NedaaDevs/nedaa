import { useTranslation } from "react-i18next";

import type { Stage } from "@/types/umrah";

/** What the screens after a finished rite say of the rite ahead. */
export type NextRiteText = {
  name: string;
  /** The button that starts it. */
  start: string;
  /** The button that rests before it. */
  rest: string;
  /** The title while resting before it. */
  resting: string;
  /** The line that names it as next. */
  nextLine: string;
};

/** The rite ahead's words, for the rite-complete view and the guide's home. */
export const useNextRiteText = () => {
  const { t } = useTranslation();
  return (next: Stage): NextRiteText => {
    const name = t(next.titleKey);
    return {
      name,
      start: t("umrah.riteDone.start", { rite: name }),
      rest: t("umrah.riteDone.rest", { rite: name }),
      resting: t("umrah.rest.title", { rite: name }),
      nextLine: t("umrah.nextStage", { name }),
    };
  };
};

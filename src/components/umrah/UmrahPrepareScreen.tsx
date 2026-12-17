import { useState, type ReactElement } from "react";
import { useRoute } from "expo-router";
import { useTranslation } from "react-i18next";

import { PaneRoute } from "@/components/navigation/PaneRoute";
import { UmrahPrepareList } from "@/components/navigation/pane-families/umrahPrepare";
import { UmrahAudienceSheet } from "@/components/umrah/UmrahAudienceSheet";
import { useUmrahGuideStore } from "@/stores/umrahGuide";

export const UmrahPrepareScreen = () => {
  const { t } = useTranslation();
  const [choosing, setChoosing] = useState(false);
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const setAudience = useUmrahGuideStore((state) => state.setSelectedGender);

  return (
    <>
      <UmrahPrepareList onOpenAudience={() => setChoosing(true)} />
      <UmrahAudienceSheet
        isOpen={choosing}
        current={audience}
        confirmLabel={t("common.save")}
        onConfirm={(next) => {
          setAudience(next);
          setChoosing(false);
        }}
        onClose={() => setChoosing(false)}
      />
    </>
  );
};

/** A preparation topic supplies the interactive list when there is room beside it. */
export const UmrahPrepareTopic = ({ children }: { children: ReactElement }) => {
  const route = useRoute();
  return (
    <PaneRoute route={route} besideList={<UmrahPrepareScreen />}>
      {children}
    </PaneRoute>
  );
};

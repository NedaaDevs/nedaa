import { useEffect, useEffectEvent, useRef, useState, type Ref } from "react";
import type { ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";

import { CalculationSheet } from "@/components/calculation/CalculationSheet";
import { MethodCard } from "@/components/calculation/MethodCard";
import { TodayPreview } from "@/components/calculation/TodayPreview";
import { useCalculationChoices } from "@/components/calculation/useCalculationChoices";
import { HijriAdjustmentSheet } from "@/components/hijri/HijriAdjustmentSheet";
import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import { ChoiceSetting } from "@/components/settings/ChoiceSetting";
import type { StepProps } from "@/components/onboarding/flow/types";
import { useStepPrimary } from "@/components/onboarding/flow/useStepPrimary";
import { FocusCountdown } from "@/components/today/FocusCountdown";
import { PrayerGrid } from "@/components/today/PrayerGrid";
import { PrayerTimesState } from "@/components/today/PrayerTimesState";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { SpokenStatus } from "@/components/ui/live-region";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  CALCULATION_PICKER,
  CALCULATION_TITLE_KEY,
  type OnboardingCalculationPicker,
} from "@/constants/Calculation";
import { FOCUS_LAYOUT } from "@/constants/Countdown";
import { ONBOARDING_PATH } from "@/constants/Onboarding";
import { CLOCK_FORMAT, NUMERAL_STYLE } from "@/constants/Preferences";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { AppLocale } from "@/enums/app";
import { useApplyCalculation } from "@/hooks/useApplyCalculation";
import { usePlace } from "@/hooks/usePlace";
import { useTodayDates } from "@/hooks/useTodayDates";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import type { AladhanSettings } from "@/types/providers/aladhan";

/** The Settings apply as a step runs it: busy holds back and skip. */
const useStepApply = ({ setBusy, onNext }: Pick<StepProps, "setBusy" | "onNext">) => {
  const applying = useApplyCalculation();
  const discardDraft = useProviderSettingsStore((store) => store.discardDraft);

  // An unapplied draft ends with the step; a running apply keeps its own.
  useEffect(() => () => discardDraft(), [discardDraft]);

  const reportBusy = useEffectEvent(setBusy);
  useEffect(() => {
    reportBusy(applying.busy);
  }, [applying.busy]);

  const applyAndContinue = async () => {
    await applying.apply();
    // A change the times do not follow yet keeps the step, for a retry.
    const { isModified, pendingReapply } = useProviderSettingsStore.getState();
    if (!isModified && !pendingReapply) onNext();
  };

  return { ...applying, applyAndContinue };
};

/** The provider's method for this city, changed through the Settings parts. */
export const CalculationStep = ({
  onNext,
  setBusy,
  setPrimary,
  headingRef,
  onHeadingLayout,
  progress,
}: StepProps) => {
  const { t } = useTranslation();
  const city = usePlace().city;
  const { draft, updateSettings, methodLabel, auto, asrName, midnightName, inUse } =
    useCalculationChoices();
  const { state, busy, applyAndContinue } = useStepApply({ setBusy, onNext });
  const [picker, setPicker] = useState<OnboardingCalculationPicker>(CALCULATION_PICKER.METHOD);
  const [open, setOpen] = useState(false);
  // Top level: the compiler runs a hook inside a literal on first render only.
  const methodOpener = useRef<ViewInstance>(null);
  const asrOpener = useRef<ViewInstance>(null);
  const midnightOpener = useRef<ViewInstance>(null);
  const openers = {
    [CALCULATION_PICKER.METHOD]: methodOpener,
    [CALCULATION_PICKER.ASR]: asrOpener,
    [CALCULATION_PICKER.MIDNIGHT]: midnightOpener,
  };

  useStepPrimary(
    setPrimary,
    state === STICKY_ACTION_STATE.HIDDEN
      ? null
      : { label: t("onboarding.calculation.apply"), onPress: () => void applyAndContinue() }
  );

  const show = (next: OnboardingCalculationPicker) => {
    setPicker(next);
    setOpen(true);
  };
  const detailRow = (row: OnboardingCalculationPicker, value: string | undefined) => (
    <ListRow
      ref={openers[row]}
      variant={LIST_ROW_VARIANT.GROUPED}
      title={t(CALCULATION_TITLE_KEY[row])}
      status={value}
      hint={t("a11y.opens", { name: t(CALCULATION_TITLE_KEY[row]) })}
      disabled={busy}
      onPress={() => show(row)}
    />
  );

  return (
    <>
      <StepBody>
        <StepHeading
          headingRef={headingRef}
          onHeadingLayout={onHeadingLayout}
          progress={progress}
          title={t("onboarding.calculation.title")}
          body={
            city
              ? t("onboarding.calculation.intro", { city })
              : t("settings.calculation.introNoPlace")
          }
        />
        <TodayPreview draft={draft} />
        <SkyOccluder>
          <VStack gap="$4">
            <MethodCard
              ref={methodOpener}
              name={methodLabel}
              auto={auto}
              disabled={busy}
              onPress={() => show(CALCULATION_PICKER.METHOD)}
            />
            <ListGroup>
              {detailRow(CALCULATION_PICKER.ASR, asrName)}
              {detailRow(CALCULATION_PICKER.MIDNIGHT, midnightName)}
            </ListGroup>
            <Text size="sm" color="$mutedSky">
              {t("onboarding.calculation.tuningLater")}
            </Text>
          </VStack>
        </SkyOccluder>
      </StepBody>

      <CalculationSheet
        picker={picker}
        isOpen={open}
        onClose={() => setOpen(false)}
        settings={draft}
        inUse={inUse}
        onChange={updateSettings}
        opener={openers[picker]}
      />
    </>
  );
};

const CLOCK_FORMATS = Object.values(CLOCK_FORMAT);
const NUMERAL_STYLES = Object.values(NUMERAL_STYLE);

/** The city's times, over the choices that change them. */
export const TimesStep = ({
  onNext,
  setBusy,
  setPrimary,
  headingRef,
  onHeadingLayout,
  progress,
  session,
  setSession,
  path,
}: StepProps) => {
  const { t } = useTranslation();
  const city = usePlace().city;
  const locale = useAppStore((state) => state.locale);
  const use24HourTime = usePreferencesStore((state) => state.use24HourTime);
  const setUse24HourTime = usePreferencesStore((state) => state.setUse24HourTime);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const setUseWesternNumerals = usePreferencesStore((state) => state.setUseWesternNumerals);
  const { hijri } = useTodayDates();
  const { draft, updateSettings, methodLabel, asrName, inUse } = useCalculationChoices();
  const { busy, status, openingStatus, apply, applyAndContinue } = useStepApply({
    setBusy,
    onNext,
  });
  // A failed apply outlives the step: the rows show a choice the times do not yet follow.
  const isModified = useProviderSettingsStore((store) => store.isModified);
  const pendingReapply = useProviderSettingsStore((store) => store.pendingReapply);
  // An upgrade also arrives owing a refetch nobody asked for; only a change made here counts.
  const owed = pendingReapply && (path === ONBOARDING_PATH.FIRST_RUN || session.calculationChanged);
  const pending = !busy && (isModified || owed);
  const [continuing, setContinuing] = useState(false);
  /** The choices the running or failed apply carries. */
  const [changed, setChanged] = useState<OnboardingCalculationPicker[]>([]);
  const [picker, setPicker] = useState<OnboardingCalculationPicker>(CALCULATION_PICKER.METHOD);
  const [open, setOpen] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const methodOpener = useRef<ViewInstance>(null);
  const asrOpener = useRef<ViewInstance>(null);
  const hijriOpener = useRef<ViewInstance>(null);

  // A choice saves at once, so the cards show it; an unchanged one fetches nothing.
  const choose = (patch: Partial<AladhanSettings>) => {
    const unapplied = useProviderSettingsStore.getState().isModified;
    updateSettings(patch);
    if (!useProviderSettingsStore.getState().isModified) return;
    setSession({ calculationChanged: true });
    setChanged((rows) => (unapplied ? [...rows, picker] : [picker]));
    void apply();
  };

  const retry = async () => {
    setContinuing(true);
    await applyAndContinue();
    setContinuing(false);
  };

  // The pressed button stays, busy, while its apply runs.
  useStepPrimary(
    setPrimary,
    pending || (busy && continuing)
      ? {
          label: t("onboarding.calculation.apply"),
          onPress: () => void retry(),
          busy: busy && continuing,
        }
      : null
  );

  const show = (next: OnboardingCalculationPicker) => {
    setPicker(next);
    setOpen(true);
  };
  const sheetRow = (
    ref: Ref<ViewInstance>,
    title: string,
    value: string | undefined,
    onPress: () => void,
    { hint = t("a11y.opens", { name: title }), working = false } = {}
  ) => (
    <ListRow
      ref={ref}
      variant={LIST_ROW_VARIANT.GROUPED}
      title={title}
      status={value}
      // The value to compare with a mosque's is read in full.
      wrapStatus
      hint={hint}
      disabled={busy}
      busy={working}
      onPress={onPress}
    />
  );

  return (
    <>
      <StepBody>
        <StepHeading
          headingRef={headingRef}
          onHeadingLayout={onHeadingLayout}
          progress={progress}
          title={city ? t("onboarding.times.title", { city }) : t("onboarding.calculation.title")}
          body={t("onboarding.times.body")}
        />
        <PrayerTimesState />
        <FocusCountdown layout={FOCUS_LAYOUT.CENTRED} />
        <SkyOccluder>
          <PrayerGrid />
        </SkyOccluder>
        {/* Said once for the whole apply; the line follows its steps. */}
        <SpokenStatus message={busy ? openingStatus : null} />
        {status ? (
          <Text size="helper" color="$mutedSky" textAlign="center">
            {status}
          </Text>
        ) : null}
        {pending ? (
          <Text size="helper" color="$mutedSky" textAlign="center">
            {t("settings.calculation.today.pending")}
          </Text>
        ) : null}
        <SkyOccluder>
          <ListGroup>
            {sheetRow(
              methodOpener,
              t(CALCULATION_TITLE_KEY[CALCULATION_PICKER.METHOD]),
              methodLabel,
              () => show(CALCULATION_PICKER.METHOD),
              { working: busy && changed.includes(CALCULATION_PICKER.METHOD) }
            )}
            {sheetRow(
              asrOpener,
              t(CALCULATION_TITLE_KEY[CALCULATION_PICKER.ASR]),
              asrName,
              () => show(CALCULATION_PICKER.ASR),
              { working: busy && changed.includes(CALCULATION_PICKER.ASR) }
            )}
            <ChoiceSetting title={t("settings.preferences.clock.title")}>
              <SegmentedChoice
                options={CLOCK_FORMATS}
                value={use24HourTime ? CLOCK_FORMAT.TWENTY_FOUR_HOUR : CLOCK_FORMAT.TWELVE_HOUR}
                onChange={(format) => setUse24HourTime(format === CLOCK_FORMAT.TWENTY_FOUR_HOUR)}
                accessibilityLabel={t("settings.preferences.clock.title")}
                label={(format) => t(`settings.preferences.clock.options.${format}`)}
                spokenLabel={(format) => t(`settings.preferences.clock.spoken.${format}`)}
              />
            </ChoiceSetting>
            {/* Only Arabic writes numbers in digits of its own. */}
            {locale === AppLocale.AR ? (
              <ChoiceSetting title={t("settings.preferences.numerals.title")}>
                <SegmentedChoice
                  options={NUMERAL_STYLES}
                  value={western ? NUMERAL_STYLE.WESTERN : NUMERAL_STYLE.ARABIC}
                  onChange={(style) => setUseWesternNumerals(style === NUMERAL_STYLE.WESTERN)}
                  accessibilityLabel={t("settings.preferences.numerals.title")}
                  label={(style) => t(`settings.preferences.numerals.options.${style}`)}
                  spokenLabel={(style) => t(`settings.preferences.numerals.spoken.${style}`)}
                  literalDigits
                />
              </ChoiceSetting>
            ) : null}
            {sheetRow(
              hijriOpener,
              t("settings.hijri.date.title"),
              hijri,
              () => setAdjusting(true),
              { hint: t("a11y.hijriCalendar.adjustHint") }
            )}
          </ListGroup>
        </SkyOccluder>
      </StepBody>

      <CalculationSheet
        picker={picker}
        isOpen={open}
        onClose={() => setOpen(false)}
        settings={draft}
        inUse={inUse}
        onChange={choose}
        opener={picker === CALCULATION_PICKER.METHOD ? methodOpener : asrOpener}
      />
      <HijriAdjustmentSheet
        isOpen={adjusting}
        onClose={() => setAdjusting(false)}
        opener={hijriOpener}
        help={t("onboarding.times.hijriHelp")}
      />
    </>
  );
};

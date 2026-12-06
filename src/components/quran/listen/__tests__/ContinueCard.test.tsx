import { act, screen, userEvent } from "@testing-library/react-native";

import { ContinueCard } from "@/components/quran/listen/ContinueCard";
import { QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { spokenPlaybackTime } from "@/utils/playbackTime";
import { localizedSurahName } from "@/utils/surahName";

const AL_KAHF = 18;
const onPress = jest.fn();
const t = i18n.t.bind(i18n);

const renderCard = (
  position = 760,
  rtl = false,
  voice = { reciter: "Muhammad Siddiq Al-Minshawi", style: "Murattal" }
) =>
  renderWithTheme(
    <ContinueCard
      surah={AL_KAHF}
      reciter={voice.reciter}
      style={voice.style}
      position={position}
      duration={1640}
      spoken={t("a11y.quran.listen.continue", {
        surah: localizedSurahName(AL_KAHF),
        time: spokenPlaybackTime(position, t),
      })}
      onPress={onPress}
    />,
    { isRTL: rtl }
  );

describe("ContinueCard", () => {
  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("shows the surah, the voice it stopped in and where", async () => {
    await renderCard();

    expect(screen.getByText("Continue listening")).toBeOnTheScreen();
    expect(screen.getByText("Al-Kahf")).toBeOnTheScreen();
    expect(screen.getByText("Muhammad Siddiq Al-Minshawi · Murattal")).toBeOnTheScreen();
    expect(screen.getByText("· from 12:40")).toBeOnTheScreen();
  });

  // Only the voice may shorten; the time keeps its whole width.
  it.each([
    [AppLocale.EN, "· from 4:53:29"],
    [AppLocale.AR, "· من 4:53:29"],
  ])("shows the whole time beside a long voice in %s", async (locale, time) => {
    await act(() => i18n.changeLanguage(locale));
    await renderCard(4 * 3600 + 53 * 60 + 29, locale === AppLocale.AR, {
      reciter: "Abdul Basit Abdul Samad Muhammad Abdul Samad Salim",
      style: "Mujawwad (Egyptian Radio Recording)",
    });

    const shown = screen.getByTestId(QURAN_LISTEN_TEST_ID.CONTINUE_TIME);
    expect(shown).toHaveTextContent(time);
    expect(shown.props.numberOfLines).toBeUndefined();
    expect(shown).toHaveStyle({ flexShrink: 0 });
    expect(screen.getByText(/^Abdul Basit .* · Mujawwad/).props.numberOfLines).toBe(1);
  });

  it("speaks the place in words and resumes on a press", async () => {
    await renderCard();
    const card = screen.getByTestId(QURAN_LISTEN_TEST_ID.CONTINUE);

    expect(card).toHaveProp("accessibilityHint", "Resumes the surah where it stopped");

    expect(card).toHaveAccessibleName(
      "Continue Surah Al-Kahf from 12 minutes 40 seconds, Reciter: Muhammad Siddiq Al-Minshawi, Murattal"
    );
    await userEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(controlProblems()).toEqual([]);
  });

  it("names only the part of the time above zero", async () => {
    await renderCard(40);

    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.CONTINUE)).toHaveAccessibleName(
      "Continue Surah Al-Kahf from 40 seconds, Reciter: Muhammad Siddiq Al-Minshawi, Murattal"
    );
  });

  it("speaks the minute and the second in Arabic", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    await renderCard(760, true);

    expect(screen.getByText("متابعة الاستماع")).toBeOnTheScreen();
    expect(screen.getByTestId(QURAN_LISTEN_TEST_ID.CONTINUE)).toHaveAccessibleName(
      "متابعة الاستماع إلى سورة الكهف من الدقيقة 12 والثانية 40، القارئ: Muhammad Siddiq Al-Minshawi، Murattal"
    );
  });
});

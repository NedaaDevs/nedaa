import { Redirect, useLocalSearchParams } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_CALENDAR_PARAM, HIJRI_CALENDAR_SECTION } from "@/constants/HijriCalendar";
import { hijriDateParams, readHijriDateParams } from "@/utils/hijriConverter";

// The calendar converts dates: a carried Hijri date opens on its day, any other
// route on the panel that takes a Gregorian date.
const HijriConverter = () => {
  const carried = readHijriDateParams(useLocalSearchParams());
  return (
    <Redirect
      href={{
        pathname: BACK_DESTINATION.HIJRI_CALENDAR.href,
        params: carried
          ? hijriDateParams(carried)
          : { [HIJRI_CALENDAR_PARAM.SECTION]: HIJRI_CALENDAR_SECTION.CONVERTER },
      }}
    />
  );
};

export default HijriConverter;

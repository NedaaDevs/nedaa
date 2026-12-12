import { Redirect } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";

// Reminders for the other times sit on them, on Today.
const OtherRemindersRedirect = () => <Redirect href={BACK_DESTINATION.HOME.href} />;

export default OtherRemindersRedirect;

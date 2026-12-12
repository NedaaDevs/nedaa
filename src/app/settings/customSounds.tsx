import { Redirect } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";

// The user's own sounds live in every sound list.
const CustomSoundsRedirect = () => <Redirect href={BACK_DESTINATION.SETTINGS.href} />;

export default CustomSoundsRedirect;

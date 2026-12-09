import { Redirect } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";

// Full playback sits in each prayer's Athan and Iqama, on Today.
const AthanPlaybackRedirect = () => <Redirect href={BACK_DESTINATION.HOME.href} />;

export default AthanPlaybackRedirect;

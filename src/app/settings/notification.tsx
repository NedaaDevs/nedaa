import { Redirect } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";

// Notification permission lives on the Settings row; alerts sit on Today.
const NotificationRedirect = () => <Redirect href={BACK_DESTINATION.SETTINGS.href} />;

export default NotificationRedirect;

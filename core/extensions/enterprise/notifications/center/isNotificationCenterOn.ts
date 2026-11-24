import type PageDataContext from "@core/Context/PageDataContext";
import { feature } from "@ext/toggleFeatures/features";

/** A portal's flags live in its server env and come with the page; the app keeps them in the browser. */
export const isNotificationCenterOn = (context: Pick<PageDataContext, "features"> | undefined): boolean =>
	context?.features ? context.features.includes("notifications") : feature("notifications");

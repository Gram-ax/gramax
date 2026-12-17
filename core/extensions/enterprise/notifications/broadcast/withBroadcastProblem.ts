import { GesError } from "@ext/enterprise/errors/GesError";
import type { BroadcastProblem } from "@ext/enterprise/notifications/broadcast/types";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

/** Known rejections can be shown next to the form. A transport failure leaves the send outcome unknown. */
export async function withBroadcastProblem<T>(run: () => Promise<T>): Promise<T | BroadcastProblem> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof DefaultError) return { problem: error.message };
		if (error instanceof GesError && error.code === "unauthorized")
			return { problem: t("notifications.broadcast.error.sender-access") };
		throw error;
	}
}

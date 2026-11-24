import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

type Reason =
	| "invalid-url"
	| "unauthorized"
	| "forbidden"
	| "not-found"
	| "http-timeout"
	| "rate-limit"
	| "server"
	| "http"
	| "network"
	| "timeout"
	| "invalid-response";

export default class ConfluenceServerError extends DefaultError {
	readonly field: "url" | "token";

	constructor(
		reason: Reason,
		public readonly status = 0,
		cause?: Error,
	) {
		const key = `confluence.connection.${reason}` as const;
		const values = { status };
		super(t(key, values), cause, { messageTemplate: { key, values } });
		this.field = reason === "unauthorized" || reason === "forbidden" ? "token" : "url";
	}
}

export const getConfluenceServerErrorReason = (status: number, cause?: Error): Reason => {
	switch (status) {
		case 0:
			// These requests only use httpFetch's internal timeout signal.
			return cause?.name === "TimeoutError" ||
				cause?.name === "AbortError" ||
				/timed?\s*out|timeout|^Request cancell?ed$/i.test(cause?.message ?? "")
				? "timeout"
				: "network";
		case 401:
			return "unauthorized";
		case 403:
			return "forbidden";
		case 404:
			return "not-found";
		case 408:
		case 504:
			return "http-timeout";
		case 429:
			return "rate-limit";
		default:
			return status >= 500 ? "server" : "http";
	}
};

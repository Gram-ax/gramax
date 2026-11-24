import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";

export const InvalidSourceDataErrorCode = "invalid-source-data";

export class InvalidSourceData extends DefaultError {
	constructor(sourceName: string, cause?: Error) {
		// Technical message for logs; the reader's copy is in `InvalidSourceDataError.tsx`.
		super(`Source data for '${sourceName}' failed validation`, cause, {
			errorCode: InvalidSourceDataErrorCode,
			sourceName,
		});
	}

	get type() {
		return ErrorType.NetworkApi;
	}
}

import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type Searcher from "@ext/serach/Searcher";
import type {
	ProgressArgs,
	SearchArgs,
	SearcherProgressGenerator,
	SearchResult,
	UpdateIndexArgs,
} from "@ext/serach/Searcher";

export const searchUnavailableError = (cause: Error): DefaultError =>
	cause instanceof DefaultError
		? cause
		: new DefaultError(
				"Search unavailable",
				cause,
				{ showCause: true, logCause: false },
				false,
				"The search could not be initiated.",
			);

export class UnavailableSearcher implements Searcher {
	constructor(private _error: Error) {}

	async search(_args: SearchArgs): Promise<SearchResult[]> {
		throw searchUnavailableError(this._error);
	}

	async updateIndex(_args: UpdateIndexArgs): Promise<void> {}

	async indexVersion(): Promise<number> {
		return 0;
	}

	async *progress(_args: ProgressArgs): SearcherProgressGenerator {
		yield { type: "done" };
	}
}

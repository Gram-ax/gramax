import type {
	FeedbackArticle,
	FeedbackWriteResult,
	GesDiscussion,
	GesNewComment,
	GesRating,
} from "@ext/enterprise/feedback/types";

// A GES that hangs instead of refusing must not keep the portal server waiting.
const GES_TIMEOUT_MS = 10_000;

export default class FeedbackApi {
	constructor(
		private _gesUrl: string,
		private _token: string,
	) {}

	async listComments({ catalog, article }: FeedbackArticle): Promise<GesDiscussion | null> {
		const res = await this._fetch("GET", `comments/get?${new URLSearchParams({ catalog, article })}`);
		return res.ok ? await res.json() : null;
	}

	addComment(article: FeedbackArticle, comment: GesNewComment): Promise<FeedbackWriteResult> {
		return this._write("POST", "comments/add", { ...article, ...comment });
	}

	editComment(id: string, text: string): Promise<FeedbackWriteResult> {
		return this._write("POST", "comments/edit", { id, text });
	}

	deleteComment(id: string): Promise<FeedbackWriteResult> {
		return this._write("POST", "comments/delete", { id });
	}

	setProcessed(id: string, processed: boolean): Promise<FeedbackWriteResult> {
		return this._write("POST", "comments/processed", { id, processed });
	}

	async getRating({ catalog, article }: FeedbackArticle): Promise<GesRating | null> {
		const res = await this._fetch("GET", `rating/get?${new URLSearchParams({ catalog, article })}`);
		return res.ok ? await res.json() : null;
	}

	async setRating(article: FeedbackArticle, value: number, reason?: string): Promise<FeedbackWriteResult> {
		return { success: (await this._fetch("POST", "rating/set", { ...article, value, reason })).ok };
	}

	private async _write(method: string, path: string, body?: object): Promise<FeedbackWriteResult> {
		const res = await this._fetch(method, path, body);
		return { success: res.ok };
	}

	private _fetch(method: string, path: string, body?: object): Promise<Response> {
		return fetch(`${this._gesUrl}/enterprise/modules/feedback/${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${this._token}`,
				...(body && { "Content-Type": "application/json" }),
			},
			...(body && { body: JSON.stringify(body) }),
			signal: AbortSignal.timeout(GES_TIMEOUT_MS),
		});
	}
}

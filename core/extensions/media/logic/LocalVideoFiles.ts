import { answerByteRange } from "@core/Api/byteRange";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type { ReadFileRange } from "@ext/media/logic/LocalLfsObjects";
import { remember } from "@ext/media/stream/remember";
import { plain } from "@ext/media/stream/responses";

export const LOCAL_FILE_ROUTE = "f/";

const MAX_FILES = 1000;

export interface LocalVideoFile {
	path: string;
	size: () => Promise<number>;
	mime: string;
}

const readFailed = (error: unknown): null => {
	addEvent("read-failed", Level.Important, { error: String(error) });
	return null;
};

export class LocalVideoFiles {
	private readonly _ids = new Map<string, string>();
	private readonly _files = new Map<string, LocalVideoFile>();

	constructor(
		private readonly _read: ReadFileRange,
		private readonly _windowBytes: number,
	) {}

	route(file: LocalVideoFile): string {
		const id = this._ids.get(file.path) ?? crypto.randomUUID();
		remember(this._ids, file.path, id, MAX_FILES);
		remember(this._files, id, file, MAX_FILES);
		return `${LOCAL_FILE_ROUTE}${id}`;
	}

	async handle(request: Request, path: string): Promise<Response> {
		const file = this._files.get(path.slice(LOCAL_FILE_ROUTE.length));
		if (!file) return plain(404);
		if (request.method !== "GET" && request.method !== "HEAD") return plain(405, { Allow: "GET, HEAD" });

		const size = await file.size().catch(readFailed);
		if (size === null) return plain(404);
		const isHead = request.method === "HEAD";
		const range = isHead ? null : request.headers.get("range");
		const answer = answerByteRange(file.mime, range, size, isHead ? undefined : this._windowBytes);
		const headers = { ...answer.headers, "Cache-Control": "no-store" };
		if (isHead || !answer.span) return new Response(null, { status: answer.status, headers });

		const { start, end } = answer.span;
		const bytes = await this._read(file.path, start, end).catch(readFailed);
		if (bytes?.byteLength !== end - start + 1) return plain(404);
		return new Response(bytes, { status: answer.status, headers });
	}
}

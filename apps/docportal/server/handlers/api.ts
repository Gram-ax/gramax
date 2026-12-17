/** biome-ignore-all lint/suspicious/noExplicitAny: expected */
import { findCommand } from "@app/commands";
import getVideoFile from "@app/commands/article/video/getFile";
import getVideoUrl from "@app/commands/article/video/getUrl";
import prepareVideoFile from "@app/commands/article/video/prepareFile";
import { ResponseKind } from "@app/types/ResponseKind";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import trustedClientAddress from "@core/Api/trustedClientAddress";
import type HashItem from "@core/Hash/HashItems/HashItem";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import {
	isPortalAgentRequestAuthorized,
	isPortalCommandAllowed,
	isPortalRequestWithinLimit,
} from "@ext/agent/core/portalAccess";
import type ServerContext from "../types/ServerContext";
import withContext from "../utils/withContext";
import respondByteRange from "./respondByteRange";

const API_PREFIX = "/api/";

const commandPathOf = (path: URL): string | null =>
	path.pathname.startsWith(API_PREFIX) ? path.pathname.slice(API_PREFIX.length) : null;

const VIDEO_TICKET_COMMANDS = new Set([getVideoUrl.path, prepareVideoFile.path]);

/** Issuing a video ticket waits on the LFS host for a batch and a probe, as long as a media request may. */
export const isVideoTicketRequest = (path: URL) => VIDEO_TICKET_COMMANDS.has(commandPathOf(path));

export const isVideoDownloadRequest = (path: URL) =>
	commandPathOf(path) === getVideoFile.path && path.searchParams.get("download") === "true";

const api = async ({ path, req, res, app, commands }: ServerContext) => {
	const commandPath = commandPathOf(path);
	if (commandPath === null) return;

	const command = isPortalCommandAllowed(commandPath) ? findCommand(commands, commandPath) : null;
	if (!command) {
		console.error(`Command ${path} not found`);
		return new Response("Not Found", { status: 404 });
	}

	try {
		const signal = req.bunReq.signal;
		const query = Object.fromEntries(path.searchParams);
		const body = await parseBody(req.bunReq);
		let response: Response | undefined;
		const ctx = await app.contextFactory.fromNode({ req, res });
		if (!isPortalAgentRequestAuthorized(commandPath, ctx.user)) {
			return res.mergeInto(new Response("Unauthorized", { status: 401 }));
		}
		const clientAddress = trustedClientAddress(req.bunReq.headers.get("x-forwarded-for"), req.remoteAddress);
		if (!isPortalRequestWithinLimit(commandPath, ctx.user, clientAddress)) {
			return new Response("Too Many Requests", { status: 429 });
		}

		const runCommand = new ApiMiddleware(async () => {
			const ctx = await app.contextFactory.fromNode({ req, res });
			const params = command.params(ctx, query, body, signal);
			const result = await withContext(ctx, async () => await command.do(params));

			if (signal.aborted) {
				response = new Response(null, { status: 499 });
				return;
			}

			response = res.mergeInto(
				(await respond(req.bunReq, command.kind, result)) ?? new Response("Not Found", { status: 404 }),
			);
		});
		await buildMiddleware(app, commands, command.middlewares, runCommand).Process(req, res);

		return response ?? res.getBunResponse();
	} catch (error) {
		console.error(`API error ${path.pathname}:`, error);
		return new Response(JSON.stringify({ error: "Internal Server Error" }), {
			status: 500,
			headers: { "Content-Type": "application/json" },
		});
	}
};

const parseBody = async (req: Request) => {
	if (!req.body) return;

	const contentType = req.headers.get("Content-Type") ?? "";

	if (contentType.includes("application/json")) {
		return await req.json();
	}

	if (contentType.includes("text/")) {
		const text = await req.text();
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}

	if (contentType.includes("multipart/form-data")) {
		return await req.formData();
	}

	return await req.arrayBuffer();
};

const respond = async (req: Request, kind: ResponseKind, commandResult: any) => {
	if (kind === ResponseKind.none) {
		return new Response("OK", { status: 200 });
	}

	// A plain command may answer with an object: the other platforms send it as JSON, and the client parses it so.
	const isPlainObject = kind === ResponseKind.plain && typeof commandResult === "object" && commandResult !== null;
	if (kind === ResponseKind.json || isPlainObject) {
		return new Response(JSON.stringify(commandResult), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	}

	if (kind === ResponseKind.css)
		return new Response(commandResult, {
			status: 200,
			headers: { "Content-Type": "text/css" },
		});

	if (kind === ResponseKind.plain)
		return new Response(commandResult, {
			status: 200,
			headers: { "Content-Type": "text/plain" },
		});

	if (kind === ResponseKind.blob) {
		if (!commandResult) return new Response(null, { status: 204 });

		const { mime, hashItem } = commandResult as {
			mime: MimeTypes;
			hashItem: HashItem;
		};
		let response = new Response();
		if (hashItem)
			response = new Response((await hashItem.getContentAsBinary()) as any, {
				status: 200,
			});
		if (mime) response.headers.set("Content-Type", mime);
		if (mime === MimeTypes.xml || mime === MimeTypes.xls || mime === MimeTypes.xlsx)
			response.headers.set(
				"Content-Disposition",
				`attachment; filename=${encodeURIComponent((req as any).query?.src as string)}`,
			);

		return response;
	}

	if (kind === ResponseKind.file) {
		return new Response(commandResult, { status: 200 });
	}

	if (kind === ResponseKind.redirect) {
		if (typeof commandResult !== "string" || !commandResult) {
			return new Response(null, { status: 404 });
		}
		return new Response(commandResult, {
			status: 302,
			headers: { Location: commandResult },
		});
	}

	if (kind === ResponseKind.html) {
		return new Response(commandResult, {
			status: 200,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		});
	}

	if (kind === ResponseKind.byteRange) return commandResult ? respondByteRange(req, commandResult) : null;

	if (kind === ResponseKind.stream) {
		const { mime, iterator } = commandResult;
		return new Response(generatorToReadableStream(iterator), {
			headers: {
				"Content-Type": mime ?? "application/octet-stream",
				"Cache-Control": "no-store",
			},
		});
	}

	throw new Error("Invalid ResponseKind");
};

const generatorToReadableStream = (iterator: AsyncGenerator<string, void, void>): ReadableStream<Uint8Array> => {
	const encoder = new TextEncoder();

	return new ReadableStream({
		async pull(controller) {
			const item = await iterator.next();
			if (item.done === true) {
				controller.close();
				return;
			}

			controller.enqueue(encoder.encode(item.value));
		},
		async cancel() {
			await iterator.return?.();
		},
	});
};

export default api;

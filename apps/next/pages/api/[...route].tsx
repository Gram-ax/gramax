import { findCommand } from "@app/commands";
import getApp from "@app/node/app";
import getCommands from "@app/node/commands";
import type Application from "@app/types/Application";
import { ResponseKind } from "@app/types/ResponseKind";
import { applyCors } from "@components/libs/cors";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import type Middleware from "@core/Api/middleware/Middleware";
import { parseBody } from "@core/Api/middleware/utils";
import type Query from "@core/Api/Query";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { isPortalCommandAllowed, isPortalRequestWithinLimit, resolveClientAddress } from "@ext/agent/core/portalAccess";
import type { NextApiRequest, NextApiResponse } from "next";
import { withContext } from "../../logic/Context/ContextHook";

export default async (req: ApiRequest, res: ApiResponse) => {
	const controller = new AbortController();
	req.clientAbortSignal = controller.signal;
	(res as unknown as NextApiResponse).on("close", () => controller.abort());

	const path = (req.query.route as string[]).join("/");

	await applyCors(req, res);

	const app = await getApp();
	const commands = getCommands(app);
	const command = isPortalCommandAllowed(path) ? findCommand(commands, path) : null;
	if (!command) {
		console.error(`Command ${path} not found`);
		res.statusCode = 404;
		return res.end();
	}

	const process: Middleware = new ApiMiddleware(async (req, res) => {
		const ctx = await app.contextFactory.fromNode({ req, res });
		const remoteAddress = (req as unknown as NextApiRequest).socket.remoteAddress ?? null;
		const clientAddress = resolveClientAddress(req.headers["x-forwarded-for"] ?? null, remoteAddress);
		if (!isPortalRequestWithinLimit(path, ctx.user, clientAddress)) {
			res.statusCode = 429;
			return res.end();
		}
		// Next has already percent-decoded the query. Decoding it a second time here ate the escaping of
		// any value that legitimately contains a percent sign: a versioned catalog name arrives as
		// `test-docs:releases%2Fv1.0` and became `test-docs:releases/v1.0`, which matches no version, so
		// every command silently answered for the actual (unversioned) catalog instead.
		const params = command.params(ctx, req.query as Query, parseBody(req.body), controller.signal);

		const result = await withContext(ctx, async () => await command.do(params));
		if (controller.signal.aborted) return;

		await respond(app, req, res, command.kind, result);
	});

	await buildMiddleware(app, commands, command.middlewares, process).Process(req, res);
};

// biome-ignore lint/suspicious/noExplicitAny: expected
const respond = async (app: Application, req: ApiRequest, res: ApiResponse, kind: ResponseKind, commandResult: any) => {
	if (kind === ResponseKind.none) return res.end();

	if (kind === ResponseKind.json) return apiUtils.sendJson(res, commandResult);

	if (kind === ResponseKind.plain) return apiUtils.sendPlainText(res, commandResult);

	if (kind === ResponseKind.css) return apiUtils.sendCss(res, commandResult);

	if (kind === ResponseKind.blob) {
		if (!commandResult) return res.end();
		const { mime, hashItem } = commandResult;
		if (mime) res.setHeader("Content-Type", mime);
		if (mime === MimeTypes.xml || mime === MimeTypes.xls || mime === MimeTypes.xlsx)
			res.setHeader(
				"Content-Disposition",
				`attachment; filename=${encodeURIComponent(req.query?.src as string)}`,
			);
		if (hashItem) return await apiUtils.sendWithETag(req, res, hashItem, app.hashes);
		return res.end();
	}

	if (kind === ResponseKind.file) {
		return res.end(commandResult);
	}

	if (kind === ResponseKind.redirect) {
		if (typeof commandResult !== "string" || !commandResult) {
			res.statusCode = 404;
			return res.end();
		}
		res.redirect(commandResult);
		return res.end();
	}

	if (kind === ResponseKind.html) {
		res.setHeader("Content-type", "text/html; charset=utf-8");
		return res.send(commandResult);
	}

	if (kind === ResponseKind.stream) {
		const { mime, iterator } = commandResult;
		(res as unknown as NextApiResponse).writeHead(200, {
			"Content-Type": mime ?? "application/octet-stream",
			"Cache-Control": "no-store",
		});

		for await (const item of iterator) (res as unknown as NextApiResponse).write(item);
		return res.end();
	}

	throw new Error("Invalid ResponseKind");
};

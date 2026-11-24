import { findCommand } from "@app/commands";
import type Application from "@app/types/Application";
import { ResponseKind } from "@app/types/ResponseKind";
import getApp from "@app/web/app";
import getCommands from "@app/web/commands";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import type Middleware from "@core/Api/middleware/Middleware";
import type Query from "@core/Api/Query";
import type HashItem from "@core/Hash/HashItems/HashItem";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import type Method from "@core-ui/ApiServices/Types/Method";
import type MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import trimRoutePrefix from "@core-ui/ApiServices/trimRoutePrefix";
import { pluginCommandExecutor } from "@plugins/core/pluginCommandExecutor";
import { findPluginCommand } from "@plugins/store";
import WebApiResponse from "./WebApiResponse";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const getFetchSelf =
	(getPathname = () => window.location.pathname) =>
	async (
		url: Url,
		body?: BodyInit,
		_mime?: MimeTypes,
		_method?: Method,
		_notifyError?: boolean,
		OnDidCommand?: (command: string, args: object, result: unknown) => void,
		signal?: AbortSignal,
	): Promise<FetchResponse> => {
		const route = trimRoutePrefix(url);
		const res: ApiResponse = new WebApiResponse();
		const app = await getApp();
		const commands = getCommands(app);
		const command = findCommand(commands, route);

		if (!command) {
			const pluginHandler = findPluginCommand(route);
			if (pluginHandler) {
				const ctx = { commands: pluginCommandExecutor, app };
				const result = await pluginHandler(parseBody(body) ?? url.query, ctx);
				await respond(app, {} as ApiRequest, res, ResponseKind.json, result);
				return res as unknown as FetchResponse;
			}
			const msg = `Route ${route} was not found`;
			res.statusCode = 404;
			res.send(msg);
			return res as unknown as FetchResponse;
		}

		Object.entries(url.query)
			.filter(([, v]) => !!v)
			.forEach(([k, v]) => {
				// Some callers (e.g. ApiUrlCreator.getBranch*) pre-encode values with encodeURIComponent,
				// so we decode here. Others pass raw user input that may contain a lone "%" (e.g. search query),
				// which would throw URIError — in that case we keep the original value.
				try {
					url.query[k] = decodeURIComponent(v);
				} catch {
					url.query[k] = v;
				}
			});

		const req: ApiRequest = { headers: {}, query: url.query, body: parseBody(body), clientAbortSignal: signal };

		const process: Middleware = new ApiMiddleware(async (req, res) => {
			const ctx = await app.contextFactory.fromWeb({
				language: RouterPathProvider.parsePath(getPathname())?.language,
			});
			const params = command.params(ctx, req.query as Query, req.body, signal);
			const result = await command.do(params);
			OnDidCommand?.(route, req.query, result);
			await respond(app, req, res, command.kind, result);
		});

		await buildMiddleware(app, commands, command.middlewares, process).Process(req, res);

		return res as unknown as FetchResponse;
	};

const parseBody = (body: BodyInit) => {
	if (body === "") return body;
	if (!body) return;
	if (typeof body !== "string") return body;
	try {
		return JSON.parse(body);
	} catch {
		return body;
	}
};

const respond = async (
	_app: Application,
	_req: ApiRequest,
	res: ApiResponse,
	kind: ResponseKind,
	// biome-ignore lint/suspicious/noExplicitAny: commandResult is any
	commandResult: any,
) => {
	if (kind === ResponseKind.none) return;

	if (kind === ResponseKind.json) return apiUtils.sendJson(res, commandResult);

	if (kind === ResponseKind.plain) return apiUtils.sendPlainText(res, commandResult);

	if (kind === ResponseKind.css) return apiUtils.sendCss(res, commandResult);

	if (kind === ResponseKind.blob) return res.send(await (commandResult?.hashItem as HashItem)?.getContentAsBinary());

	if (kind === ResponseKind.file) return res.send(commandResult);

	if (kind === ResponseKind.redirect) return res.redirect(commandResult);

	if (kind === ResponseKind.html) return res.send(commandResult);

	if (kind === ResponseKind.stream)
		return res.send(generatorToReadableStream(commandResult.iterator ?? commandResult));

	throw new Error("Invalid ResponseKind");
};

function generatorToReadableStream(gen: AsyncGenerator<string, void, void>): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();

	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			const item = await gen.next();
			if (item.done === true) {
				controller.close();
			} else {
				controller.enqueue(encoder.encode(item.value));
			}
		},
		async cancel() {
			if (gen.return) await gen.return();
		},
	});
}

export default getFetchSelf;

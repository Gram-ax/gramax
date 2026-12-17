import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { parseBody } from "@core/Api/middleware/utils";
import type Context from "@core/Context/Context";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import serializeError from "@ext/errorHandlers/logic/serializeError";
import { resolveUsageSelection } from "@ext/serach/modulith/utils/resolveUsageSelection";
import type { MaterialUsageRequest } from "@ext/serach/Searcher";

const unavailable = () => new DefaultError(null, undefined, { messageTemplate: { key: "try-again", values: {} } });

const getMaterialUsages: Command<
	{ request: MaterialUsageRequest; ctx: Context; signal?: AbortSignal },
	{ mime: string; iterator: AsyncGenerator<string, void, void> }
> = Command.create({
	path: "elements/fragment/getMaterialUsages",
	kind: ResponseKind.stream,
	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],
	async do({ request, ctx, signal }) {
		const { wm, searcherManager } = this._app;
		const workspace = wm.current();
		const reference = request?.selectionReference;
		const requestedMaterial = request?.material;
		const validMaterial =
			requestedMaterial === undefined ||
			(Boolean(requestedMaterial) &&
				typeof requestedMaterial === "object" &&
				["fragment", "template"].includes(requestedMaterial.kind) &&
				typeof requestedMaterial.owner === "string" &&
				Boolean(requestedMaterial.owner) &&
				typeof requestedMaterial.path === "string" &&
				Boolean(requestedMaterial.path));
		if (
			!reference ||
			!["fragment", "template"].includes(reference.kind) ||
			typeof reference.id !== "string" ||
			!reference.id ||
			typeof reference.lookedUpIn !== "string" ||
			(reference.scope !== undefined && typeof reference.scope !== "string") ||
			!validMaterial ||
			workspace.path() !== request.workspacePath ||
			!["workspace", "catalog", "article"].includes(request.coverage?.type)
		)
			throw unavailable();
		const material = await resolveUsageSelection(workspace, ctx, reference, request.material);
		if (!material) throw unavailable();
		const searcher = searcherManager.getSearcher();
		if (!searcher.materialUsages) throw unavailable();
		const events = searcher.materialUsages({ ...request, material, ctx, signal });
		const iterator = async function* () {
			try {
				for await (const event of events) {
					if (signal?.aborted) return;
					yield `${JSON.stringify(event)}\n`;
					if (event.type !== "catalog") return;
				}
			} catch (error) {
				if (signal?.aborted) return;
				if (!(error instanceof DefaultError)) throw error;
				yield `${JSON.stringify({ type: "partial", failedCatalogs: [], error: serializeError(error) })}\n`;
			}
		};
		return { mime: "application/x-ndjson", iterator: iterator() };
	},
	params(ctx, _query, body, signal) {
		return { request: parseBody(body) as MaterialUsageRequest, ctx, signal };
	},
});

export default getMaterialUsages;

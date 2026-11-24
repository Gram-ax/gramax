import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import { isSettled, type OperationEvent, type OperationKind, type OperationState } from "@core/Operations/Operation";
import { genNDJson } from "@core/utils/genNDJson";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type User from "@ext/security/logic/User/User";
import type { Workspace } from "@ext/workspace/Workspace";
import { Command } from "../../types/Command";

const SHARED_SERVER_KINDS: OperationKind[] = ["clone", "recover"];

const servesManyUsers = (): boolean => getExecutingEnvironment() === "docportal";

async function* sharedOnly(
	events: AsyncGenerator<OperationEvent, void, void>,
	user: User,
	currentWorkspace: () => Workspace | undefined,
): AsyncGenerator<OperationEvent, void, void> {
	const visible = new Set<string>();
	const allows = (operation: OperationState): boolean => {
		if (!SHARED_SERVER_KINDS.includes(operation.kind)) return false;
		const workspace = currentWorkspace();
		if (!workspace) return false;
		let subject: unknown;
		try {
			subject = JSON.parse(operation.subject);
		} catch {
			return false;
		}
		if (
			!Array.isArray(subject) ||
			subject.length !== 2 ||
			subject[0] !== workspace.path() ||
			typeof subject[1] !== "string"
		)
			return false;

		const catalog = workspace.getAllCatalogs().get(subject[1]);
		// A cancelled clone removes its catalog before the final event reaches the card that was watching it.
		if (!catalog) return isSettled(operation.status) && visible.delete(operation.id);
		if (
			(!user.isLogged && !isCatalogListed(catalog)) ||
			!SecurityRules.canReadCatalog(user, catalog.perms, catalog.name)
		) {
			visible.delete(operation.id);
			return false;
		}
		if (isSettled(operation.status)) visible.delete(operation.id);
		else visible.add(operation.id);
		return true;
	};

	for await (const event of events) {
		if (event.type === "snapshot") yield { type: "snapshot", operations: event.operations.filter(allows) };
		else if (allows(event.operation)) yield event;
	}
}

const watch: Command<
	{ ctx: Context; signal?: AbortSignal },
	{ mime: string; iterator: AsyncGenerator<string, void, void> }
> = Command.create({
	path: "operations/watch",

	kind: ResponseKind.stream,

	do({ ctx, signal }) {
		const { operations, logger, wm } = this._app;

		// The stream is read after the command has answered: no middleware is left to catch its failure.
		const generator = async function* (): AsyncGenerator<string, void, void> {
			try {
				const events = operations.watch(signal);
				yield* genNDJson(servesManyUsers() ? sharedOnly(events, ctx.user, () => wm.maybeCurrent()) : events);
			} catch (error) {
				logger.logError(error);
			}
		};

		return {
			mime: "application/x-ndjson",
			iterator: generator(),
		};
	},

	params(ctx, _q, _body, signal) {
		return { ctx, signal };
	},
});

export default watch;

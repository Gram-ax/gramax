import { isAbortError } from "@core/utils/isAbortError";
import { type NDJsonReadStream, readNDJson } from "@core/utils/readNDJson";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { SerializedError } from "@ext/errorHandlers/logic/serializeError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import t from "@ext/localization/locale/translate";
import type {
	MaterialIdentity,
	MaterialReference,
	MaterialUsageDiagnostic,
	MaterialUsageEvent,
	MaterialUsageItem,
	MaterialUsageRequest,
} from "@ext/serach/Searcher";
import { sameMaterialIdentity } from "@ext/serach/Searcher";
import { useEffect, useRef, useState } from "react";

type CatalogPortion = Extract<MaterialUsageEvent, { type: "catalog" }>;
type FailedCatalog = Extract<MaterialUsageEvent, { type: "partial" }>["failedCatalogs"][number];

export interface MaterialUsagesState {
	status: "idle" | "loading" | "complete" | "partial";
	groups: CatalogPortion[];
	failedCatalogs: FailedCatalog[];
}

const emptyState: MaterialUsagesState = { status: "idle", groups: [], failedCatalogs: [] };
const transportError = (cause?: Error) => new DefaultError(t("try-again"), cause);
const commandFailed = (error: Error) => new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed });

const isCatalog = (catalog: MaterialUsageItem["catalog"]): boolean =>
	Boolean(catalog && typeof catalog.name === "string" && typeof catalog.title === "string");
const isMaterial = (material: MaterialIdentity): boolean =>
	Boolean(
		material &&
			["fragment", "template"].includes(material.kind) &&
			typeof material.owner === "string" &&
			typeof material.path === "string",
	);
const isReference = (reference: MaterialReference): boolean =>
	Boolean(
		reference &&
			["fragment", "template"].includes(reference.kind) &&
			typeof reference.id === "string" &&
			typeof reference.lookedUpIn === "string" &&
			(reference.scope === undefined || typeof reference.scope === "string"),
	);
const isError = (error: SerializedError): boolean =>
	Boolean(
		error &&
			typeof error.message === "string" &&
			typeof error.props === "object" &&
			error.props &&
			typeof error.isWarning === "boolean",
	);
const isDiagnostic = (diagnostic: MaterialUsageDiagnostic): boolean =>
	Boolean(
		diagnostic &&
			["content-unavailable", "catalog-unavailable", "changed"].includes(diagnostic.reason) &&
			(diagnostic.articles === undefined ||
				(Array.isArray(diagnostic.articles) &&
					diagnostic.articles.every(
						(article) =>
							article && typeof article.title === "string" && typeof article.pathname === "string",
					))),
	);
const sameReference = (left: MaterialReference, right: MaterialReference): boolean =>
	left.kind === right.kind &&
	left.id === right.id &&
	left.lookedUpIn === right.lookedUpIn &&
	left.scope === right.scope;

const checkEvent = (event: MaterialUsageEvent, request: MaterialUsageRequest) => {
	if (!event || !["catalog", "complete", "partial"].includes(event.type)) throw transportError();
	if (event.type !== "catalog") {
		if (
			!Array.isArray(event.failedCatalogs) ||
			!event.failedCatalogs.every(
				(catalog: FailedCatalog) =>
					isCatalog(catalog) &&
					typeof catalog.pathname === "string" &&
					(catalog.diagnostic === undefined || isDiagnostic(catalog.diagnostic)),
			)
		)
			throw transportError();
		if (event.type === "complete" && event.failedCatalogs.length) throw transportError();
		if (event.type === "partial" && event.error !== undefined && !isError(event.error)) throw transportError();
		return;
	}
	if (!isCatalog(event.catalog) || !Array.isArray(event.items)) throw transportError();
	if (request.coverage.type !== "workspace" && request.coverage.catalogName !== event.catalog.name)
		throw transportError();
	for (const item of event.items) {
		if (
			!item?.article ||
			!isCatalog(item.catalog) ||
			typeof item.article.path !== "string" ||
			typeof item.article.pathname !== "string" ||
			typeof item.article.title !== "string" ||
			typeof item.article.language !== "string" ||
			item.catalog?.name !== event.catalog.name ||
			!item.target ||
			!isMaterial(item.target.material) ||
			!isReference(item.target.selectionReference) ||
			!Array.isArray(item.target.chain) ||
			!item.target.chain.every((step) => step && isMaterial(step.material) && isReference(step.reference)) ||
			item.target.consumer?.catalogName !== event.catalog.name ||
			item.target.consumer.articlePath !== item.article.path ||
			item.target.consumer.language !== item.article.language ||
			(request.material && !sameMaterialIdentity(item.target.material, request.material)) ||
			!sameReference(item.target.selectionReference, request.selectionReference) ||
			(request.coverage.type === "article" &&
				(item.article.path !== request.coverage.articlePath ||
					item.article.language !== request.coverage.language))
		)
			throw transportError();
	}
};

const rowKey = (item: MaterialUsageItem) =>
	JSON.stringify([item.catalog.name, item.article.path, item.article.language]);

export const useMaterialUsages = (open: boolean, request: MaterialUsageRequest): MaterialUsagesState => {
	const apiUrlCreator = useApiUrlCreator();
	const requestKey = JSON.stringify(request);
	const generation = useRef(0);
	const [state, setState] = useState({ ...emptyState, requestKey });

	useEffect(() => {
		const currentGeneration = ++generation.current;
		if (!open) {
			setState((previous) =>
				generation.current === currentGeneration ? { ...emptyState, requestKey } : previous,
			);
			return;
		}
		const currentRequest: MaterialUsageRequest = JSON.parse(requestKey);
		const controller = new AbortController();
		let reader: NDJsonReadStream;
		let streamFailure: unknown;
		let settled = false;
		const active = () => generation.current === currentGeneration && !controller.signal.aborted;
		const update = (change: (previous: MaterialUsagesState) => MaterialUsagesState) => {
			if (active()) setState((previous) => (active() ? { ...change(previous), requestKey } : previous));
		};
		const closeReader = async () => {
			if (!reader) return;
			const held = reader;
			reader = undefined;
			try {
				await held.cancel();
			} catch (error) {
				if (!settled && streamFailure === undefined) throw error;
			} finally {
				held.releaseLock();
			}
		};
		update(() => ({ ...emptyState, status: "loading" }));

		const run = async () => {
			try {
				const response = await FetchService.fetch<unknown>(
					apiUrlCreator.getMaterialUsages(currentRequest),
					JSON.stringify(currentRequest),
					MimeTypes.json,
					undefined,
					true,
					undefined,
					controller.signal,
				);
				if (!response.ok) {
					update((previous) => ({ ...previous, status: "partial" }));
					return;
				}
				if (!response.body) throw transportError();
				reader = response.body.getReader();
				if (!active()) return;
				for await (const event of readNDJson<MaterialUsageEvent>(reader, controller.signal, true)) {
					if (!active()) return;
					checkEvent(event, currentRequest);
					if (event.type === "catalog") {
						update((previous) => {
							const groups = [...previous.groups];
							const index = groups.findIndex((group) => group.catalog.name === event.catalog.name);
							const held = index < 0 ? [] : groups[index].items;
							const items = [
								...new Map([...held, ...event.items].map((item) => [rowKey(item), item])).values(),
							];
							const portion = { ...event, items };
							if (index < 0) groups.push(portion);
							else groups[index] = portion;
							return { ...previous, groups };
						});
						continue;
					}
					settled = true;
					update((previous) => ({ ...previous, status: event.type, failedCatalogs: event.failedCatalogs }));
					if (event.type === "partial" && event.error)
						ErrorConfirmService.notify(event.error as DefaultError);
					return;
				}
				if (active()) throw transportError();
			} catch (error) {
				streamFailure = error;
				if (!active() || isAbortError(error)) return;
				update((previous) => ({ ...previous, status: "partial" }));
				if (error instanceof DefaultError) ErrorConfirmService.notify(error);
				else if (error instanceof SyntaxError || error instanceof DOMException)
					ErrorConfirmService.notify(transportError(error));
				else ErrorConfirmService.notify(commandFailed(error));
			} finally {
				await closeReader();
			}
		};
		void run().catch((error) => {
			if (active()) ErrorConfirmService.notify(commandFailed(error));
		});
		return () => {
			generation.current++;
			controller.abort();
			if (reader) void reader.cancel().catch(() => {});
		};
	}, [open, requestKey, apiUrlCreator]);

	return open && state.requestKey === requestKey ? state : emptyState;
};

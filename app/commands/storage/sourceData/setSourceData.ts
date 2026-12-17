import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type ConfluenceSourceData from "@ext/confluence/core/model/ConfluenceSourceData";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type NotionSourceData from "@ext/notion/model/NotionSourceData";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import { Command } from "../../../types/Command";

const SOURCE_TYPES = new Set<string>(Object.values(SourceType));

const DOMAIN_SOURCE_TYPES = new Set<SourceType>([
	SourceType.git,
	SourceType.gitLab,
	SourceType.gitHub,
	SourceType.gitVerse,
	SourceType.gitea,
	SourceType.confluenceCloud,
	SourceType.confluenceServer,
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
	if (typeof value !== "object" || value === null) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
};

const isNonEmptyString = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

const isSourceType = (value: unknown): value is SourceType => typeof value === "string" && SOURCE_TYPES.has(value);

const sanitizeBody = (body: unknown): Partial<SourceData> => {
	if (!isPlainObject(body)) return {};
	const sanitized: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(body)) {
		if (key === "ctx" || key === "raw") continue;
		sanitized[key] = value;
	}
	return sanitized as Partial<SourceData>;
};

const isValidSourceData = (data: unknown): data is SourceData => {
	if (!isPlainObject(data)) return false;
	if ("raw" in data && !isPlainObject(data.raw)) return false;
	if (!isSourceType(data.sourceType)) return false;
	if (typeof data.userEmail !== "string") return false;
	if (data.sourceType === SourceType.notion) {
		if (!isNonEmptyString((data as Partial<NotionSourceData>).workspaceName)) return false;
	} else if (DOMAIN_SOURCE_TYPES.has(data.sourceType)) {
		if (!isNonEmptyString((data as Partial<GitSourceData | ConfluenceSourceData>).domain)) return false;
	}
	return isNonEmptyString(getStorageNameByData(data as unknown as SourceData));
};

const setSourceData: Command<{ ctx: Context } & Partial<SourceData>, string> = Command.create({
	path: "storage/sourceData/setSourceData",

	kind: ResponseKind.plain,

	flags: ["otel-omit-args"],

	async do({ ctx, ...data }) {
		if (!isValidSourceData(data)) return "";

		const { wm } = this._app;
		await wm.currentOrDefault(); // to be sure that the workspace is initialized

		return this._app.rp.setSourceData(ctx, data);
	},

	params(ctx, _, body) {
		return { ...sanitizeBody(body), ctx };
	},
});

export default setSourceData;

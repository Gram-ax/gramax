/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */

import { env } from "@app/resolveModule/env";
import { type Dependency, type DependencySink, fileDependency } from "@core/ContentCache/Dependency";
import { readParseCache, writeParseCache } from "@core/ContentCache/ParseCacheStorage";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import SilentError from "@ext/errorHandlers/silent/SilentError";
import t from "@ext/localization/locale/translate";
import { Level, trace } from "@ext/loggers/opentelemetry";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import renderTableDBHtml from "@ext/tableDB/renderTableDBHtml";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import yaml from "js-yaml";

export type LocalizedString = { [lang: string]: string; default: string };

export interface Table {
	code: string; // system name
	title: LocalizedString;
	description?: LocalizedString;
	subtitle?: string;
	icon?: string;
	fields: Field[];
	tags: string | string[];
}
export interface Field {
	code: string; // system name
	title: LocalizedString;
	description?: LocalizedString;
	sqlType: string;
	default?: string; // default value
	primary?: boolean;
	nullable?: boolean;
	refObject: string; // referenced table
	tags: string | string[];
}

export interface TableWithRefs extends Table {
	refs: { [index: string]: Table };
}

export interface Diagram {
	schema: string;
	tables: TablePosition[];
}
export interface TablePosition {
	name: string;
	position?: string;
	links?: Link[];
}

export interface Link {
	field: string;
	path: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
};

export class TableDB {
	private _wm: WorkspaceManager;
	private _tables: Map<string, { tables: Table[]; source: Dependency }> = new Map();

	constructor(
		private _parser: MarkdownParser,
		private readonly _persist = true,
	) {}

	// the manager reaches AppConfig through its fields — never serialize it into a span
	@trace({ level: Level.Important, omitArgs: true })
	mountWorkspaceManager(wm: WorkspaceManager): void {
		this._wm = wm;
		this._wm.onCatalogChange(this._onChange.bind(this));
	}

	/** The same reader with no memory of schemas: each one read again from its file. */
	withoutMemory(): TableDB {
		const reader = new TableDB(this._parser, false);
		reader._wm = this._wm;
		return reader;
	}

	async getTableWithRefs(ref: ItemRef, tableName: string, sink?: DependencySink): Promise<TableWithRefs> {
		const tables = await this.getTables(ref, sink);
		const table = tables.find((table) => table.code === tableName);
		if (!table) {
			const values = { table: tableName };
			throw new DefaultError(t("diagram.error.tabledb-not-found", values), null, {
				messageTemplate: { key: "diagram.error.tabledb-not-found", values },
				titleTemplate: { key: "diagram.error.tabledb-not-found-title", values: {} },
			});
		}
		const tableWithRefs: TableWithRefs = { ...table, refs: {} };
		table.fields.forEach((field) => {
			if (field.refObject) {
				tableWithRefs.refs[field.code] = tables.find((table) => table.code === field.refObject);
			}
		});
		return tableWithRefs;
	}

	async getTables(ref: ItemRef, sink?: DependencySink): Promise<Table[]> {
		const refUid = this._getRefUID(ref);
		const known = this._tables.get(refUid);
		if (known) {
			sink?.dependOn(known.source);
			return known.tables;
		}

		const { content, source } = await this._read(ref, sink);
		// `env` answers an unset variable with "", so `||` and not `??`: a release must not keep the last one's tables.
		const recipe = env("CI_COMMIT_SHA") || env("BUILD_VERSION") || "";
		const key = this._persist ? `tabledb-v1/${this._wm.current().path()}/${refUid}` : undefined;
		if (key) {
			const stored = await readParseCache(key);
			if (stored) {
				try {
					const saved: { recipe: string; fingerprint: string; tables: Table[] } = JSON.parse(stored);
					if (
						saved?.recipe === recipe &&
						saved.fingerprint === source.fingerprint &&
						Array.isArray(saved.tables)
					) {
						this._tables.set(refUid, { tables: saved.tables, source });
						return saved.tables;
					}
				} catch {
					// A cache entry from an incompatible build can be recreated from the source.
				}
			}
		}
		const tables = this._parseSchema(ref, content);
		for (const table of tables) {
			await this._parseTableToMd(table);
			table.fields.forEach((field) => {
				if (!field.description.default && field.refObject)
					field.description.default =
						tables.find((table) => table.code === field.refObject)?.subtitle ?? null;
			});
		}
		this._tables.set(refUid, { tables, source });
		if (key) {
			try {
				await writeParseCache(key, JSON.stringify({ recipe, fingerprint: source.fingerprint, tables }));
			} catch {
				// YAML aliases can produce cyclic data; the rendered tables are still usable.
			}
		}

		return tables;
	}

	async readSchema(ref: ItemRef): Promise<Table[]> {
		return this._parseSchema(ref, (await this._read(ref)).content);
	}

	private _parseSchema(ref: ItemRef, content: string | null): Table[] {
		if (content == null) throw new SilentError(`${t("diagram.error.tabledb-file-not-found")}: "${ref.path}"`);
		const file = yaml.load(content);
		const fields = new Map<string, Field>();
		// biome-ignore lint/complexity/useLiteralKeys: `yaml.load` returns `unknown`, no property access
		const rawFields = file["$fields"];
		if (rawFields) {
			let f = rawFields;
			if (!Array.isArray(f)) {
				const fields: Field[] = [];
				for (const fkey in f) {
					const field = f[fkey];
					field.code = fkey;
					fields.push(field as Field);
				}
				f = fields;
			}
			f.forEach((field) => {
				this._localize(field);
				fields.set(field.code, field);
			});
		}

		let objects: any[];
		if (!Array.isArray(file)) {
			objects = [];
			for (const key in file as object) {
				const f = file[key];
				f.code = key;
				objects.push(f);
			}
		} else {
			objects = file;
		}
		for (const obj of objects) {
			this._localize(obj);
			if (!Array.isArray(obj.fields)) {
				const fields: Field[] = [];
				for (const fkey in obj.fields) {
					let field = obj.fields[fkey];
					if (!field) field = {};
					field.code = fkey;
					fields.push(field as Field);
				}
				obj.fields = fields;
			}
			obj.fields.forEach((field) => {
				this._localize(field);
				if (fields.has(field.code)) {
					const newField = this._recursiveAssign({}, fields.get(field.code), field);
					Object.keys(newField).map((key) => {
						field[key] = newField[key];
					});
				}
				if (field.nullable === undefined) field.nullable = true;
			});
		}
		return objects;
	}

	async readDiagram(ref: ItemRef, sink?: DependencySink): Promise<Diagram> {
		const { content: file } = await this._read(ref, sink);
		if (file == null) return null;

		let raw: unknown;
		try {
			raw = yaml.load(file);
		} catch (e) {
			if (e instanceof yaml.YAMLException) return null;
			throw e;
		}
		if (!isRecord(raw) || typeof raw.schema !== "string" || !raw.schema.trim()) return null;

		const positions = this._normalizeDiagramTables(raw.tables);
		if (!positions) return null;

		const diagram = raw as unknown as Diagram;
		diagram.tables = positions;
		return diagram;
	}

	private _normalizeDiagramTables(rawTables: unknown): TablePosition[] | null {
		if (rawTables == null) return [];

		if (Array.isArray(rawTables)) {
			const positions: TablePosition[] = [];
			for (const item of rawTables) {
				if (!isRecord(item)) return null;
				const links = this._normalizeTableLinks(item.links);
				if (!links) return null;
				const position = item as unknown as TablePosition;
				position.links = links;
				positions.push(position);
			}
			return positions;
		}

		if (!isRecord(rawTables)) return null;

		const positions: TablePosition[] = [];
		for (const [key, entry] of Object.entries(rawTables)) {
			if (entry != null && !isRecord(entry)) return null;
			const position = (entry ?? { name: null }) as unknown as TablePosition;
			const links = this._normalizeTableLinks(position.links);
			if (!links) return null;
			position.name = key;
			position.links = links;
			positions.push(position);
		}
		return positions;
	}

	private _normalizeTableLinks(rawLinks: unknown): Link[] | null {
		if (rawLinks == null) return [];

		if (Array.isArray(rawLinks)) {
			if (!rawLinks.every(isRecord)) return null;
			return rawLinks as unknown as Link[];
		}

		if (!isRecord(rawLinks)) return null;

		const links: Link[] = [];
		for (const [key, entry] of Object.entries(rawLinks)) {
			if (!isRecord(entry)) return null;
			const link = entry as unknown as Link;
			link.field = key;
			links.push(link);
		}
		return links;
	}

	private _onChange(): void {
		this._tables = new Map();
	}

	/** A file that is there but failed to read is not a missing one: the result then rests on the failure. */
	private async _read(ref: ItemRef, sink?: DependencySink): Promise<{ content: string | null; source: Dependency }> {
		const fp = this._wm.current().getFileProvider();
		let content: string | null = null;
		try {
			content = await fp.read(ref.path);
		} catch {
			if (await fp.exists(ref.path).catch(() => true)) sink?.markIncomplete();
		}
		const source = fileDependency(ref.path, content);
		sink?.dependOn(source);
		return { content, source };
	}

	private async _parseToMd(str: string): Promise<string> {
		if (!str) return str;
		const content = await this._parser.parse(str);
		return renderTableDBHtml(content.tree);
	}

	private async _parseTableToMd(table: Table): Promise<void> {
		table.subtitle = (await this._parseToMd(table.subtitle)) ?? null;
		for (const lang in table.description) {
			table.description[lang] = await this._parseToMd(table.description[lang]);
		}
		for (const field of table.fields) {
			for (const lang in field.description) {
				field.description[lang] = await this._parseToMd(field.description[lang]);
			}
		}
	}

	private _getRefUID(ref: ItemRef): string {
		return `${ref.storageId}@${ref.path}`;
	}

	private _recursiveAssign(...obj: any[]) {
		function newAssign(obj1: any, obj2: any) {
			const keys = Object.keys(obj2);
			keys.forEach((key) => {
				let value = obj2[key];
				if (value == null || value === undefined) return;
				if (typeof value === "object") {
					value = newAssign({}, value);
					if (Object.keys(value).length) obj1[key] = value;
				} else obj1[key] = value;
			});
			return obj1;
		}
		return obj.reduce((prev, current) => newAssign(prev, current));
	}

	private _localize(obj): void {
		const localizedTitle: LocalizedString = { default: null },
			localizedDescription: LocalizedString = { default: null };
		localizedTitle.default = obj.title ?? null;
		localizedDescription.default = obj.description ?? null;
		const titleProp = "title_";
		const descriptionProp = "description_";
		for (const key in obj) {
			if (key.startsWith(titleProp) && key.length === titleProp.length + 2) {
				const lang = key.slice(titleProp.length);
				localizedTitle[lang] = obj[key];
			}
			if (key.startsWith(descriptionProp) && key.length === descriptionProp.length + 2) {
				const lang = key.slice(descriptionProp.length);
				localizedDescription[lang] = obj[key];
			}
		}
		obj.title = localizedTitle;
		obj.description = localizedDescription;
	}
}

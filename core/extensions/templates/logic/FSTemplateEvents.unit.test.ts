import type Context from "@core/Context/Context";
import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import { parseWrittenContent } from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { FSEvents } from "@core/FileStructue/FileStructure";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import FSTemplateEvents from "./FSTemplateEvents";

it("reparses a cached template body on the first properties update selecting another template", async () => {
	const events = createEventEmitter<FSEvents>();
	const fs = { events } as FileStructure;
	const templates = new Map([
		["first", "First template body"],
		["second", "Second template body"],
	]);
	const catalog = {
		props: {},
		customProviders: {
			templateProvider: { getArticle: (id: string) => ({ getContent: async () => templates.get(id) }) },
		},
	} as unknown as Catalog;
	const item = new Article({
		ref: { path: new Path("docs/article.md"), storageId: "docs" },
		parent: null,
		props: { title: "Article", template: "first" },
		logicPath: "docs/article",
		content: "",
		lastModified: 0,
		fs,
	});
	const templateEvents = new FSTemplateEvents();
	templateEvents.mount(fs);
	await events.emit("before-item-create", { catalog, mutableItem: { item } } as Parameters<
		FSEvents["before-item-create"]
	>[0]);
	const parser = new MarkdownParser();
	const factory = { fromArticle: async () => undefined } as unknown as ParserContextFactory;
	const ctx = {} as Context;
	const parsed = await parseWrittenContent(item, catalog, ctx, parser, factory);
	expect(JSON.stringify(parsed.tree)).toContain("First template body");

	for (const selected of ["second", "first"]) {
		item.props.template = selected;
		await events.emit("item-props-updated", {
			catalog,
			item,
			ref: item.ref,
			props: item.props,
			makeResourceUpdater: () => null,
		} as Parameters<FSEvents["item-props-updated"]>[0]);
		const next = await parseWrittenContent(item, catalog, ctx, parser, factory);
		expect(JSON.stringify(next.tree)).toContain(templates.get(selected));
	}
});

it("keeps item-pre-save subscription alive after GC and subsequent listeners so block-property edits persist", async () => {
	const events = createEventEmitter<FSEvents>();
	const fs = { events } as FileStructure;
	const catalog = { props: {} } as unknown as Catalog;
	const item = new Article({
		ref: { path: new Path("docs/article.md"), storageId: "docs" },
		parent: null,
		props: { title: "Article", template: "tpl", properties: [{ id: "BZ2iq", value: ["Old text"] }] },
		logicPath: "docs/article",
		content: "",
		lastModified: 0,
		fs,
	});
	const templateEvents = new FSTemplateEvents();
	templateEvents.mount(fs);
	templateEvents.withParser(
		{
			parse: async () => ({
				tree: {
					type: "doc",
					content: [{ type: "block-property", attrs: { bind: "BZ2iq" }, content: [] }],
				},
			}),
		} as unknown as MarkdownParser,
		{ render: async () => "Updated text" } as unknown as MarkdownFormatter,
		{ fromArticle: async () => undefined } as unknown as ParserContextFactory,
	);

	await events.emit("before-item-create", { catalog, mutableItem: { item } } as Parameters<
		FSEvents["before-item-create"]
	>[0]);

	await new Promise((resolve) => setTimeout(resolve, 10));
	try {
		require("bun").gc(true);
	} catch {
		require("v8").setFlagsFromString("--expose_gc");
		require("vm").runInNewContext("gc")();
	}

	const extraToken = item.events.on("item-pre-save", () => {});
	const mutable = {
		content: "[block-property:BZ2iq]\n\nUpdated text\n\n[/block-property]",
		props: { title: "Article", template: "tpl", properties: [{ id: "BZ2iq", value: ["Old text"] }] },
	};
	await item.events.emit("item-pre-save", { item, mutable });

	expect(extraToken).toBeDefined();
	expect(mutable.props.properties).toEqual([{ id: "BZ2iq", value: ["Updated text"] }]);
});

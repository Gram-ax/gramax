import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { FSEvents } from "@core/FileStructue/FileStructure";
import { PropertyTypes } from "@ext/properties/models";
import FSPropertyEvents from "./FSPropertyEvents";

it("keeps item-pre-save subscription alive after GC and subsequent listeners", async () => {
	const events = createEventEmitter<FSEvents>();
	const fs = { events } as FileStructure;
	const catalog = {
		props: {
			properties: [{ name: "Status", id: "Status", type: PropertyTypes.text }],
		},
	} as unknown as Catalog;
	const item = new Article({
		ref: { path: new Path("docs/article.md"), storageId: "docs" },
		parent: null,
		props: { title: "Article", properties: [] },
		logicPath: "docs/article",
		content: "",
		lastModified: 0,
		fs,
	});

	const propEvents = new FSPropertyEvents(fs);
	propEvents.mount();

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
	const mutable: { content: string; props: Record<string, unknown> } = {
		content: "",
		props: { title: "Article", properties: [] },
	};
	await item.events.emit("item-pre-save", { item, mutable });

	expect(extraToken).toBeDefined();
	expect(mutable.props.properties).toBeUndefined();
});

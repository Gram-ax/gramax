import type { PluginProps } from "@gramax/sdk";
import type { MenuContext } from "@gramax/sdk/ui";
import { Plugin } from "@plugins/api/sdk";
import { Extension } from "@plugins/api/sdk/editor";
import { EsModuleShimsLoader } from "@plugins/core/EsModuleShimsLoader";
import { PluginManager } from "@plugins/core/PluginManager";
import { pluginCommandExecutor } from "@plugins/core/pluginCommandExecutor";
import { ServiceKey } from "@plugins/core/ServiceKey";
import { ExtensionType } from "@plugins/types";

const plugin = {
	metadata: { id: "demo", name: "demo", version: "1.0.0", entryPoint: "index.js", disabled: false },
	scriptUrl: "blob:demo",
};

const loaded = new Map<string, TaggedPlugin>();
const eventCalls: string[] = [];

abstract class TaggedPlugin extends Plugin {
	readonly tag: string;

	constructor(props?: PluginProps) {
		super(props);
		this.tag = props?.gesUrl ?? "";
		loaded.set(this.tag, this);
	}
}

class CommandPlugin extends TaggedPlugin {
	onload() {
		this.ctx.commands.register("send", async () => this.tag);
	}
}

class TagFormatter extends Extension {
	constructor(private _tag: string) {
		super();
	}

	addFormatter = () => ({ [this._tag]: { open: "", close: "" } });
}

class ExtensionPlugin extends TaggedPlugin {
	onload() {
		this.registerExtension(new TagFormatter(this.tag));
	}
}

class MenuPlugin extends TaggedPlugin {
	onload() {
		this.ctx.ui.menus.registerModifier((items) => [...items, { id: this.tag } as (typeof items)[number]]);
	}
}

class EventPlugin extends TaggedPlugin {
	onload() {
		this.ctx.events.on("git:branch:before-checkout", () => {
			eventCalls.push(this.tag);
			return true;
		});
	}
}

const mockImport = (PluginClass: new (props?: PluginProps) => Plugin, waitFor = 1) => {
	let importing = 0;
	let openBarrier: () => void;
	const barrier = new Promise<void>((resolve) => {
		openBarrier = resolve;
	});
	jest.spyOn(EsModuleShimsLoader.prototype, "load").mockResolvedValue(undefined);
	jest.spyOn(EsModuleShimsLoader.prototype, "importModule").mockImplementation(async () => {
		if (++importing === waitFor) openBarrier();
		await barrier;
		return PluginClass as never;
	});
};

// Both managers have set up their SDK dependencies before either plugin's onload runs.
const loadTogether = (PluginClass: new (props?: PluginProps) => Plugin) => {
	mockImport(PluginClass, 2);
	return Promise.all([
		PluginManager.init([plugin], { gesUrl: "first" }),
		PluginManager.init([plugin], { gesUrl: "second" }),
	]);
};

const formatterTags = (manager: PluginManager) =>
	manager.container
		.get(ServiceKey.Extensions)
		.getAllExtensions(ExtensionType.Formatter)
		.flatMap((formatter) => Object.keys(formatter));

const menuItemIds = async (manager: PluginManager) => {
	const items = await manager.container.get(ServiceKey.Menus).applyModifiers([], {} as MenuContext);
	return items.map((item) => item.id);
};

const checkout = (manager: PluginManager) =>
	manager.container
		.get(ServiceKey.Events)
		.emit("git:branch:before-checkout", { catalogName: "docs", currentBranch: "main", targetBranch: "release" });

describe("PluginManager", () => {
	beforeEach(() => {
		jest.spyOn(pluginCommandExecutor, "execute").mockRejectedValue(new Error("not a local command"));
	});

	afterEach(() => {
		jest.restoreAllMocks();
		loaded.clear();
		eventCalls.length = 0;
	});

	describe("two managers loading at once keep their plugins' contributions apart", () => {
		test("commands", async () => {
			await loadTogether(CommandPlugin);

			await expect(loaded.get("first").ctx.commands.execute("send")).resolves.toBe("first");
			await expect(loaded.get("second").ctx.commands.execute("send")).resolves.toBe("second");
		});

		test("editor extensions", async () => {
			const [first, second] = await loadTogether(ExtensionPlugin);

			expect(formatterTags(first)).toEqual(["first"]);
			expect(formatterTags(second)).toEqual(["second"]);
		});

		test("menu modifiers", async () => {
			const [first, second] = await loadTogether(MenuPlugin);

			await expect(menuItemIds(first)).resolves.toEqual(["first"]);
			await expect(menuItemIds(second)).resolves.toEqual(["second"]);
		});

		test("event listeners", async () => {
			const [first, second] = await loadTogether(EventPlugin);

			await checkout(first);
			expect(eventCalls).toEqual(["first"]);
			await checkout(second);
			expect(eventCalls).toEqual(["first", "second"]);
		});
	});

	test("removing a plugin from one manager leaves another manager's commands", async () => {
		mockImport(CommandPlugin);
		const first = await PluginManager.init([plugin], { gesUrl: "first" });
		await PluginManager.init([plugin], { gesUrl: "second" });

		first.remove("demo");

		await expect(loaded.get("second").ctx.commands.execute("send")).resolves.toBe("second");
		await expect(loaded.get("first").ctx.commands.execute("send")).rejects.toThrow("not a local command");
	});
});

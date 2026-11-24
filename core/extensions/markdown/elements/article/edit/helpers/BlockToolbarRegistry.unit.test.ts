import { getBlockToolbarRegistry } from "@ext/markdown/elements/article/edit/helpers/BlockToolbarRegistry";
import type { Editor } from "@tiptap/core";

describe("BlockToolbarRegistry", () => {
	test("skips an entry whose node view is already gone", () => {
		const registry = getBlockToolbarRegistry({} as Editor);
		registry.set(Symbol("removed"), {
			getPos: () => {
				throw new TypeError("Cannot read properties of undefined (reading 'size')");
			},
			actions: "removed",
		});
		registry.set(Symbol("alive"), { getPos: () => 5, actions: "alive" });

		expect(registry.at(5)?.actions).toBe("alive");
	});
});

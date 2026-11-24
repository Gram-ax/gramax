/** @jest-environment node */
import { MIRROR_CHANNEL } from "@core/Operations/OperationMirror";
import savedClones from "@ext/storage/logic/savedClones";

const OLD_KEY = "clones-in-progress";

describe("savedClones", () => {
	let items: Map<string, string>;

	beforeEach(() => {
		items = new Map();
		const localStorage = {
			getItem: (key: string) => items.get(key) ?? null,
			setItem: (key: string, value: string) => void items.set(key, value),
		};
		(globalThis as { window?: unknown }).window = { localStorage };
	});

	afterEach(() => {
		delete (globalThis as { window?: unknown }).window;
	});

	test("keeps the folders being cloned until they are removed", () => {
		savedClones.add("/ws/docs");
		savedClones.add("/ws/api");
		savedClones.remove("/ws/docs");

		expect(savedClones.all()).toEqual(["/ws/api"]);
		expect(savedClones.has("/ws/api")).toBe(true);
		expect(savedClones.has("/ws/docs")).toBe(false);
	});

	test("a clone saved by a tab of the version before the mirror is not seen: nothing here could follow it", () => {
		items.set(OLD_KEY, JSON.stringify(["/ws/docs"]));

		expect(savedClones.all()).toEqual([]);
		expect(savedClones.has("/ws/docs")).toBe(false);

		savedClones.add("/ws/api");
		savedClones.remove("/ws/docs");

		expect(JSON.parse(items.get(OLD_KEY))).toEqual(["/ws/docs"]);
	});

	test("the list is kept under the name of the channel its clones are followed on", () => {
		savedClones.add("/ws/docs");

		const [key] = [...items.keys()];
		expect(key).toContain(MIRROR_CHANNEL);
		expect(key).not.toBe(OLD_KEY);
	});

	test("answers with nothing where there is no browser storage", () => {
		delete (globalThis as { window?: unknown }).window;

		savedClones.add("/ws/docs");

		expect(savedClones.all()).toEqual([]);
	});
});

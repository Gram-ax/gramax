import "@core/utils/asyncUtils";
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import getUnpublishedCatalogs from "./getUnpublishedCatalogs";

type SyncCount = { pull: number; push: number; changed: number; hasChanges: boolean };

const clean: SyncCount = { pull: 0, push: 0, changed: 0, hasChanges: false };

const storageWith = (count: SyncCount | Error) => ({
	updateSyncCount: jest.fn().mockResolvedValue(undefined),
	getSyncCount: count instanceof Error ? jest.fn().mockRejectedValue(count) : jest.fn().mockResolvedValue(count),
});

const catalog = (
	name: string,
	storage: ReturnType<typeof storageWith> | null,
	props: Record<string, unknown> = {},
	behavior: Record<string, unknown> = {},
) => [name, { name, props: { title: name.toUpperCase(), ...props }, behavior, repo: { storage } }] as const;

const unpublishedOf = async (...entries: ReturnType<typeof catalog>[]) => {
	const workspace = { getAllCatalogs: () => new Map(entries) };
	Reflect.set(getUnpublishedCatalogs, "_app", { wm: { current: () => workspace } });
	return await getUnpublishedCatalogs.do({ ctx: {} as never });
};

describe("enterpriseCloud/getUnpublishedCatalogs", () => {
	test("a catalog without storage is reported as local", async () => {
		expect(await unpublishedOf(catalog("draft", null))).toEqual([
			{ name: "draft", title: "DRAFT", reason: "local" },
		]);
	});

	test("a catalog with uncommitted or unpushed files is reported as having changes", async () => {
		const result = await unpublishedOf(
			catalog("edited", storageWith({ ...clean, changed: 2, hasChanges: true })),
			catalog("committed", storageWith({ ...clean, push: 1, hasChanges: true })),
		);

		expect(result.map(({ name, reason }) => [name, reason])).toEqual([
			["committed", "changes"],
			["edited", "changes"],
		]);
	});

	test("a catalog that is only behind the remote is left out", async () => {
		expect(await unpublishedOf(catalog("behind", storageWith({ ...clean, pull: 3, hasChanges: true })))).toEqual(
			[],
		);
	});

	test("the count is refreshed before it is read", async () => {
		const storage = storageWith(clean);
		await unpublishedOf(catalog("synced", storage));

		expect(storage.updateSyncCount).toHaveBeenCalled();
	});

	test("a catalog whose count fails is reported as unchecked", async () => {
		expect(await unpublishedOf(catalog("broken", storageWith(new Error("odb error"))))).toEqual([
			{ name: "broken", title: "BROKEN", reason: "unchecked" },
		]);
	});

	test("a catalog held by a pull is reported as unchecked without touching git", async () => {
		const storage = storageWith({ ...clean, changed: 1, hasChanges: true });
		expect(tryAcquirePull("pulling")).toBe(true);

		try {
			expect(await unpublishedOf(catalog("pulling", storage))).toEqual([
				{ name: "pulling", title: "PULLING", reason: "unchecked" },
			]);
			expect(storage.getSyncCount).not.toHaveBeenCalled();
		} finally {
			releasePull("pulling");
		}
	});

	test("hidden, unlisted and cloning catalogs are left out", async () => {
		const result = await unpublishedOf(
			catalog("hidden", null, { hidden: true }),
			catalog("tools", null, {}, { unlisted: true }),
			catalog("cloning", null, { isCloning: true }),
		);

		expect(result).toEqual([]);
	});

	test("catalogs are sorted by title and fall back to their name", async () => {
		const result = await unpublishedOf(
			catalog("b-catalog", null),
			catalog("a-catalog", null, { title: undefined }),
		);

		expect(result.map((c) => c.title)).toEqual(["a-catalog", "B-CATALOG"]);
	});
});

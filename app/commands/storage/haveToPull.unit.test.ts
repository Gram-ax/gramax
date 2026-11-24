import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import haveToPull from "./haveToPull";

const mountHaveToPull = () => {
	const repo = {
		isBare: false,
		isShouldSync: jest.fn().mockResolvedValue(true),
		storage: { getSourceName: jest.fn().mockResolvedValue("origin") },
	};
	const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue({ name: "catalog", repo }) };
	Reflect.set(haveToPull, "_app", {
		rp: { getSourceData: jest.fn().mockReturnValue({}) },
		wm: { current: () => workspace },
	});
	return repo;
};

afterEach(() => releasePull("catalog"));

test("waits for the catalog's folder instead of answering that nothing is to pull", async () => {
	// The sync question is asked once, when the catalog opens; the opening fetch and the auto-pull hold the same
	// slot, and a `false` from a busy slot dropped the question for good.
	const repo = mountHaveToPull();
	expect(tryAcquirePull("catalog")).toBe(true);

	const result = haveToPull.do({ catalogName: "catalog", ctx: {} as never, shouldFetch: true });
	await new Promise((resolve) => setTimeout(resolve, 250));
	expect(repo.isShouldSync).not.toHaveBeenCalled();

	releasePull("catalog");

	expect(await result).toBe(true);
	expect(repo.isShouldSync).toHaveBeenCalledTimes(1);
});

test("frees the catalog's folder after the check", async () => {
	const repo = mountHaveToPull();

	const result = await haveToPull.do({ catalogName: "catalog", ctx: {} as never, shouldFetch: true });

	expect(result).toBe(true);
	expect(repo.isShouldSync).toHaveBeenCalledTimes(1);
	expect(tryAcquirePull("catalog")).toBe(true);
});

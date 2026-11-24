import type { UpdateCheckResult } from "@app/resolveModule";
import { moveToGesVersion } from "@ext/enterprise/components/GesVersion/moveToGesVersion";

const setup = (results: UpdateCheckResult[]) => {
	const check = jest.fn((_clearCache: boolean) => Promise.resolve(results.shift() ?? "up-to-date"));
	const install = jest.fn(() => Promise.resolve());
	const wait = jest.fn(() => Promise.resolve());
	return { check, install, wait };
};

describe("moveToGesVersion", () => {
	it("installs the update found by the first check, clearing the cache", async () => {
		const deps = setup(["update-found"]);
		await expect(moveToGesVersion(deps)).resolves.toBe("update-found");
		expect(deps.check.mock.calls).toEqual([[true]]);
		expect(deps.install).toHaveBeenCalledTimes(1);
		expect(deps.wait).not.toHaveBeenCalled();
	});

	it("waits out a running check and installs what it downloaded", async () => {
		const deps = setup(["in-progress", "in-progress", "update-found"]);
		await expect(moveToGesVersion(deps)).resolves.toBe("update-found");
		expect(deps.check.mock.calls).toEqual([[true], [false], [false]]);
		expect(deps.wait).toHaveBeenCalledTimes(2);
		expect(deps.install).toHaveBeenCalledTimes(1);
	});

	it("does not install when there is nothing to update", async () => {
		const deps = setup(["in-progress", "up-to-date"]);
		await expect(moveToGesVersion(deps)).resolves.toBe("up-to-date");
		expect(deps.install).not.toHaveBeenCalled();
	});

	it("propagates a failed check without installing", async () => {
		const deps = setup([]);
		deps.check.mockRejectedValueOnce(new Error("offline"));
		await expect(moveToGesVersion(deps)).rejects.toThrow("offline");
		expect(deps.install).not.toHaveBeenCalled();
	});
});

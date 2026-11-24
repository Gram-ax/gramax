const mockLoad = { failuresLeft: 0 };

jest.mock("lucide-react", () => {
	if (mockLoad.failuresLeft > 0) {
		mockLoad.failuresLeft--;
		throw new Error("Failed to fetch dynamically imported module");
	}
	return { Link: () => null };
});

describe("lucideIcons", () => {
	test("loads again after a failed load instead of failing for good", async () => {
		mockLoad.failuresLeft = 1;
		let lucideIcons: () => Promise<{ Link: unknown }>;
		jest.isolateModules(() => {
			lucideIcons = require("./lucide-icons").default;
		});

		await expect(lucideIcons()).rejects.toThrow("Failed to fetch dynamically imported module");
		await expect(lucideIcons()).resolves.toHaveProperty("Link");
	});
});

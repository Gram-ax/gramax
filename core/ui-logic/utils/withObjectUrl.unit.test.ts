import withObjectUrl from "./withObjectUrl";

const createObjectUrl = jest.fn(() => "blob:image");
const revokeObjectUrl = jest.fn();

beforeAll(() => {
	globalThis.URL.createObjectURL = createObjectUrl;
	globalThis.URL.revokeObjectURL = revokeObjectUrl;
});

beforeEach(() => {
	createObjectUrl.mockClear();
	revokeObjectUrl.mockClear();
});

describe("withObjectUrl", () => {
	it("revokes the URL after a successful callback", async () => {
		const result = await withObjectUrl(new Blob(["image"]), async (url) => `loaded:${url}`);

		expect(result).toBe("loaded:blob:image");
		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:image");
	});

	it("revokes the URL when the callback rejects", async () => {
		await expect(
			withObjectUrl(new Blob(["image"]), async () => {
				throw new Error("decode failed");
			}),
		).rejects.toThrow("decode failed");

		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:image");
	});
});

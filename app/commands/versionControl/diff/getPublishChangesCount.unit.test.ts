import type Context from "@core/Context/Context";
import { countPublishChanges } from "@ext/git/core/GitPublish/logic/countPublishChanges";
import getPublishChangesCount from "./getPublishChangesCount";

jest.mock("@ext/git/core/GitPublish/logic/countPublishChanges", () => ({
	countPublishChanges: jest.fn(),
}));

describe("versionControl/diff/getPublishChangesCount command", () => {
	const ctx = {} as Context;

	beforeEach(() => {
		jest.clearAllMocks();
	});

	it("returns zero counts when the catalog does not resolve", async () => {
		const workspace = {
			getContextlessCatalog: jest.fn().mockResolvedValue(null),
			getFileStructure: jest.fn(),
		};
		Reflect.set(getPublishChangesCount, "_app", {
			wm: { current: () => workspace },
			parser: {},
			parserContextFactory: {},
		});

		await expect(getPublishChangesCount.do({ ctx, catalogName: "missing" })).resolves.toEqual({
			simple: 0,
			extended: 0,
		});
		expect(countPublishChanges).not.toHaveBeenCalled();
	});

	it("delegates to countPublishChanges for an open catalog", async () => {
		const catalog = { name: "docs" };
		const fs = {};
		const workspace = {
			getContextlessCatalog: jest.fn().mockResolvedValue(catalog),
			getFileStructure: jest.fn().mockReturnValue(fs),
		};
		Reflect.set(getPublishChangesCount, "_app", {
			wm: { current: () => workspace },
			parser: {},
			parserContextFactory: {},
		});
		jest.mocked(countPublishChanges).mockResolvedValue({ simple: 4, extended: 8 });

		await expect(getPublishChangesCount.do({ ctx, catalogName: "docs" })).resolves.toEqual({
			simple: 4,
			extended: 8,
		});
		expect(countPublishChanges).toHaveBeenCalledWith(catalog, expect.anything(), fs);
	});
});

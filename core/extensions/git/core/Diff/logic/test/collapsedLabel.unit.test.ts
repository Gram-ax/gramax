import collapsedLabel from "@ext/git/core/Diff/logic/collapsedLabel";

const RU = {
	"diff.only-changes.unchanged": "без изменений:",
	"diff.only-changes.blocks-one": "блок",
	"diff.only-changes.blocks-few": "блока",
	"diff.only-changes.blocks-many": "блоков",
};

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	...jest.requireActual("@ext/localization/locale/translate"),
	default: (key: string) => RU[key] ?? key,
}));

describe("collapsedLabel", () => {
	it("declines the number of blocks", () => {
		expect(collapsedLabel(1)).toBe("без изменений: 1 блок");
		expect(collapsedLabel(2)).toBe("без изменений: 2 блока");
		expect(collapsedLabel(6)).toBe("без изменений: 6 блоков");
	});

	it("declines teens as many", () => {
		expect(collapsedLabel(11)).toBe("без изменений: 11 блоков");
		expect(collapsedLabel(21)).toBe("без изменений: 21 блок");
	});
});

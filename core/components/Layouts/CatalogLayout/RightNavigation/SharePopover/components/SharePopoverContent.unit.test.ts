jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	INDEX_CHANGING_COMMANDS: new Set(),
	default: {
		addIndexChangingCommand: jest.fn(),
		getOverview: jest.fn(() => ({ added: 0, deleted: 0, modified: 0 })),
	},
}));

import { getArticleShareHintKey } from "./ShareLink";
import { getShareDescriptionKey, shareLevelFor, shareTabsFor } from "./SharePopoverContent";

describe("getShareDescriptionKey", () => {
	const cases: Array<[Parameters<typeof getShareDescriptionKey>[0], string]> = [
		[
			{ canEditAccess: true, isOpenSource: false, level: "catalog" },
			"catalog.share.share-toggle.description.catalog-access",
		],
		[
			{ canEditAccess: true, isOpenSource: false, level: "article" },
			"catalog.share.share-toggle.description.article-access",
		],
		[
			{ canEditAccess: true, isOpenSource: true, level: "catalog" },
			"catalog.share.share-toggle.description.owner-git",
		],
		[
			{ canEditAccess: true, isOpenSource: true, level: "article" },
			"catalog.share.share-toggle.description.owner-git",
		],
		[
			{ canEditAccess: false, isOpenSource: false, level: "catalog" },
			"catalog.share.share-toggle.description.reader",
		],
		[
			{ canEditAccess: false, isOpenSource: false, level: "article" },
			"catalog.share.share-toggle.description.reader",
		],
		[
			{ canEditAccess: false, isOpenSource: true, level: "catalog" },
			"catalog.share.share-toggle.description.reader-git",
		],
		[
			{ canEditAccess: false, isOpenSource: true, level: "article" },
			"catalog.share.share-toggle.description.reader-git",
		],
	];

	it.each(cases)("returns %s for %o", (state, expected) => {
		expect(getShareDescriptionKey(state)).toBe(expected);
	});
});

describe("getArticleShareHintKey", () => {
	const cases: Array<[Parameters<typeof getArticleShareHintKey>[0], string]> = [
		[{ canEditAccess: true, isOpenSource: false }, "catalog.share.share-toggle.article-link.owner-hint"],
		[{ canEditAccess: false, isOpenSource: false }, "catalog.share.share-toggle.article-link.reader-hint"],
		[{ canEditAccess: true, isOpenSource: true }, "catalog.share.share-toggle.article-link.git-hint"],
		[{ canEditAccess: false, isOpenSource: true }, "catalog.share.share-toggle.article-link.git-hint"],
	];

	it.each(cases)("returns %s for %o", (state, expected) => {
		expect(getArticleShareHintKey(state)).toBe(expected);
	});
});

describe("shareLevelFor", () => {
	const preferences = {
		exportFormat: "docx",
		exportLevel: "category",
		shareLevel: "article",
		tab: "export",
		webPublishLevel: "catalog",
	} as const;

	it("keeps the saved level on an article", () => {
		expect(shareLevelFor({ isArticle: true, preferences })).toBe("article");
	});

	it("falls back to the catalog level outside an article", () => {
		expect(shareLevelFor({ isArticle: false, preferences })).toBe("catalog");
	});
});

describe("shareTabsFor", () => {
	test("offers the export while downloads are allowed and leaves sharing only when they are off", () => {
		expect(shareTabsFor(true).map(({ tab }) => tab)).toEqual(["share", "export"]);
		expect(shareTabsFor(false).map(({ tab }) => tab)).toEqual(["share"]);
	});
});

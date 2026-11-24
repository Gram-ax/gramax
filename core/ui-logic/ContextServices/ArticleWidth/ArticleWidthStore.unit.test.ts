import {
	ARTICLE_SCREEN_WIDTH_VAR,
	ARTICLE_WIDTH_BOOTSTRAP_SCRIPT,
	applyArticleScreenWidth,
	resolveArticleWidth,
	snapArticleWidth,
	toggleArticleWidth,
	useArticleWidthStore,
} from "./ArticleWidthStore";

const screenWidth = () => document.documentElement.style.getPropertyValue(ARTICLE_SCREEN_WIDTH_VAR);

describe("ArticleWidthStore", () => {
	beforeEach(() => {
		localStorage.clear();
		document.documentElement.style.removeProperty(ARTICLE_SCREEN_WIDTH_VAR);
		useArticleWidthStore.setState({ width: "normal" });
	});

	it("persists only the width", () => {
		useArticleWidthStore.getState().setWidth("full");

		expect(JSON.parse(localStorage.getItem("ArticleWidth"))).toEqual({ state: { width: "full" }, version: 0 });
	});

	it("resolves the width inside the normal column and the free space", () => {
		expect(resolveArticleWidth("normal", 780, 1900)).toBe(780);
		expect(resolveArticleWidth("full", 780, 1900)).toBe(1900);
		expect(resolveArticleWidth(1200, 780, 1900)).toBe(1200);
		expect(resolveArticleWidth(600, 780, 1900)).toBe(780);
		expect(resolveArticleWidth(1200, 780, 1000)).toBe(1000);
	});

	it("snaps to the normal column and to the free space", () => {
		expect(snapArticleWidth(790, 780, 1900)).toBe("normal");
		expect(snapArticleWidth(500, 780, 1900)).toBe("normal");
		expect(snapArticleWidth(1890, 780, 1900)).toBe("full");
		expect(snapArticleWidth(1200.4, 780, 1900)).toBe(1200);
	});

	it("toggles between the normal column and the full width", () => {
		expect(toggleArticleWidth(780, 780)).toBe("full");
		expect(toggleArticleWidth(1200, 780)).toBe("normal");
		expect(toggleArticleWidth(1900, 780)).toBe("normal");
	});

	it("maps the width onto the screen width variable", () => {
		applyArticleScreenWidth("full");
		expect(screenWidth()).toBe("100%");

		applyArticleScreenWidth(1200);
		expect(screenWidth()).toBe("1200px");

		applyArticleScreenWidth("normal");
		expect(screenWidth()).toBe("");

		applyArticleScreenWidth(Number.NaN);
		expect(screenWidth()).toBe("");
	});

	it("sets the screen width before hydration from the stored width", () => {
		localStorage.setItem("ArticleWidth", JSON.stringify({ state: { width: 1300 }, version: 0 }));
		new Function(ARTICLE_WIDTH_BOOTSTRAP_SCRIPT)();
		expect(screenWidth()).toBe("1300px");
	});

	it("leaves the screen width unset when the stored width is unreadable", () => {
		localStorage.setItem("ArticleWidth", "{broken");
		new Function(ARTICLE_WIDTH_BOOTSTRAP_SCRIPT)();
		expect(screenWidth()).toBe("");

		localStorage.setItem("ArticleWidth", JSON.stringify({ state: { width: "wide" }, version: 0 }));
		new Function(ARTICLE_WIDTH_BOOTSTRAP_SCRIPT)();
		expect(screenWidth()).toBe("");
	});
});

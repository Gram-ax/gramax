import type { LanguageAlternate } from "@core/SitePresenter/SitePresenter";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import OpenGraph from "./OpenGraph";

describe("OpenGraph", () => {
	test("uses an absolute image URL", () => {
		const html = renderToStaticMarkup(
			createElement(OpenGraph, {
				basePath: "",
				domain: "https://docs.example.com",
				openGraphData: {
					title: "Article",
					description: "Description",
					pathname: "/catalog/article",
					alternates: [],
				},
			}),
		);

		expect(html).toContain('content="https://docs.example.com/test-file-stub" property="og:image"');
	});

	test("points og:url and the canonical link at the page address under the base path", () => {
		const html = renderToStaticMarkup(
			createElement(OpenGraph, {
				basePath: "/resources",
				domain: "https://docs.example.com",
				openGraphData: {
					title: "Article",
					description: "Description",
					pathname: "/catalog/article",
					alternates: [],
				},
			}),
		);

		expect(html).toContain('content="https://docs.example.com/resources/catalog/article" property="og:url"');
		expect(html).toContain('<link href="https://docs.example.com/resources/catalog/article" rel="canonical"/>');
	});

	test("links every language version of the page by its full address", () => {
		const alternates: LanguageAlternate[] = [
			{ hreflang: ContentLanguage.ru, pathname: "/docs/intro" },
			{ hreflang: ContentLanguage.en, pathname: "/docs/en/intro" },
			{ hreflang: "x-default", pathname: "/docs/intro" },
		];
		const html = renderToStaticMarkup(
			createElement(OpenGraph, {
				basePath: "/resources",
				domain: "https://docs.example.com",
				openGraphData: {
					title: "Intro",
					description: "Description",
					pathname: "/docs/en/intro",
					alternates,
				},
			}),
		);

		expect(html).toContain(
			'<link href="https://docs.example.com/resources/docs/intro" hrefLang="ru" rel="alternate"/>',
		);
		expect(html).toContain(
			'<link href="https://docs.example.com/resources/docs/en/intro" hrefLang="en" rel="alternate"/>',
		);
		expect(html).toContain(
			'<link href="https://docs.example.com/resources/docs/intro" hrefLang="x-default" rel="alternate"/>',
		);
	});
});

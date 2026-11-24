import ListItem from "@ext/markdown/elements/list/render/ListItem";
import { readFileSync } from "fs";
import { resolve } from "path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Regression for gh#969: the checkmark of a checked task item is drawn by a `label::after` rule,
// not by the checkbox itself. If that rule reaches every label inside a checked item, an unchecked
// sub-item of a checked item is drawn checked — visible in print and PDF export, where the input's
// own background is dropped and only the checkmark is left.
const articleCss = readFileSync(resolve(__dirname, "../../../../../styles/article.css"), "utf8");

// jsdom's CSSOM cannot parse article.css as a whole, so the rule preludes are read from the text.
const checkmarkSelectors = () =>
	Array.from(articleCss.matchAll(/([^{}]+)\{/g))
		.flatMap(([, prelude]) => prelude.split(","))
		.map((selector) => selector.replace(/\/\*[\s\S]*?\*\//g, "").trim())
		.filter((selector) => selector.includes("data-checked") && selector.endsWith("label::after"))
		.map((selector) => selector.replace(/::after$/, ""));

const taskList = (...items: ReactNode[]) => createElement("ul", { "data-type": "taskList" }, ...items);
const taskItem = (text: string, checked: boolean, ...nested: ReactNode[]) =>
	createElement(ListItem, { isTaskItem: true, checked, key: text }, createElement("p", null, text), ...nested);

const hasCheckmark = (container: HTMLElement, text: string) => {
	const item = Array.from(container.querySelectorAll("li")).find(
		(li) => li.querySelector(":scope > div > p")?.textContent === text,
	);
	const label = item.querySelector(":scope > label");
	return checkmarkSelectors().some((selector) => label.matches(selector));
};

describe("task item checkmark (gh#969)", () => {
	const article = document.createElement("div");
	article.className = "article";

	beforeAll(() => {
		article.innerHTML = renderToStaticMarkup(
			taskList(
				taskItem(
					"Main page appearance",
					true,
					taskList(taskItem("Logo", false), taskItem("Catalog grouping", true)),
				),
				taskItem("Icon", false, taskList(taskItem("Styles", true))),
			),
		);
		document.body.append(article);
	});
	afterAll(() => article.remove());

	it("finds the checkmark rule in article.css", () => {
		expect(checkmarkSelectors().length).toBeGreaterThan(0);
	});

	it("draws the checkmark on checked items", () => {
		expect(hasCheckmark(article, "Main page appearance")).toBe(true);
		expect(hasCheckmark(article, "Catalog grouping")).toBe(true);
		expect(hasCheckmark(article, "Styles")).toBe(true);
	});

	it("does not draw the checkmark on unchecked items", () => {
		expect(hasCheckmark(article, "Icon")).toBe(false);
	});

	it("does not draw the checkmark on an unchecked sub-item of a checked item", () => {
		expect(hasCheckmark(article, "Logo")).toBe(false);
	});
});

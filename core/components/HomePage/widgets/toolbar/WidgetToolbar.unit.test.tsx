import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { fireEvent, render, screen } from "@testing-library/react";

import { createElement, createRef } from "react";
import { selectHomeSections, useHomepageLayoutStore } from "../../store/homepageLayoutStore";
import { UNCATEGORIZED_ID } from "../../utils/homeLayoutTypes";
import { TextBlockTestHost } from "../content/TextBlockTestHost";
import WidgetToolbar from "./WidgetToolbar";

const html: WidgetLayoutItem = { type: "widget", id: "w", widget: "html", w: 2, h: 2, props: { html: "" } };

const renderToolbar = (widget: WidgetLayoutItem) => {
	useHomepageLayoutStore.setState({
		activeView: "global",
		editScope: "global",
		views: { global: { sections: [{ id: UNCATEGORIZED_ID, items: [widget] }] }, personal: { sections: [] } },
		history: [],
		future: [],
		selectedWidget: { id: widget.id, historyPushed: false },
	} as never);
	const anchorRef = createRef<HTMLDivElement>();
	render(
		createElement(
			TextBlockTestHost,
			null,
			createElement("div", { ref: anchorRef }),
			createElement(WidgetToolbar, { anchorRef, update: jest.fn(), widget }),
		),
	);
};

describe("WidgetToolbar", () => {
	test.each(["content", "container"])("keeps the text block selected when focus enters preview %s", (target) => {
		renderToolbar({
			type: "widget",
			widget: "content",
			id: "text",
			w: 2,
			h: 4,
			props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
		});
		const container = document.createElement("div");
		container.setAttribute("data-tippy-root", "");
		const content = document.createElement("div");
		content.className = "tooltip-article";
		container.append(content);
		document.body.append(container);
		try {
			fireEvent.focusIn(target === "container" ? container : content);
			expect(useHomepageLayoutStore.getState().selectedWidget?.id).toBe("text");
		} finally {
			container.remove();
		}
	});

	test("text blocks use article actions without widget title, icon or style controls", () => {
		renderToolbar({
			type: "widget",
			widget: "content",
			id: "text",
			w: 2,
			h: 4,
			props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
		});
		expect(screen.getByTestId("tb-headers")).toBeTruthy();
		expect(screen.getByTestId("tb-table")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Image" })).toBeNull();
		expect(screen.getByTestId("tb-semi-blocks")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Name" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Icon" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Style" })).toBeNull();
	});
	test("ends with the delete button, after the widget's own actions", () => {
		renderToolbar(html);

		const names = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));

		expect(names).toEqual(["Edit", "Delete widget"]);
	});

	test("the delete button removes the widget and its selection", () => {
		renderToolbar(html);

		fireEvent.click(screen.getByRole("button", { name: "Delete widget" }));

		expect(selectHomeSections(useHomepageLayoutStore.getState())[0].items).toEqual([]);
		expect(useHomepageLayoutStore.getState().selectedWidget).toBeNull();
	});

	test("Esc deselects the widget", () => {
		renderToolbar(html);

		fireEvent.keyDown(document.body, { key: "Escape" });

		expect(useHomepageLayoutStore.getState().selectedWidget).toBeNull();
	});
});

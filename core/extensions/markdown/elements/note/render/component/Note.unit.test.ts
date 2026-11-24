import { PrintProvider } from "@ext/print/PrintContext";
import { act, render, screen } from "@testing-library/react";
import { createElement } from "react";
import Note, { NoteType, noteFoundElementBeforeHighlightHandler, noteIcons } from "./Note";

jest.mock("@components/Atoms/Icon", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ code }: { code: string }) => require("react").createElement("i", { "data-icon": code }),
}));

const note = (props: Record<string, unknown>) =>
	createElement(
		Note,
		{ collapsed: true, disableRender: true, title: "Детали", type: NoteType.danger, ...props },
		createElement("pre", null, "стек вызова"),
	);

describe("A collapsed note", () => {
	test("keeps its body out of the page until the reader opens it", () => {
		render(note({}));

		expect(screen.queryByText("стек вызова")).toBeNull();
		expect(screen.getByText("Детали")).toBeTruthy();
	});

	test("hands the reader a chevron to open it with", () => {
		const { container } = render(note({}));

		expect(container.querySelector('[data-icon="chevron-right"]')).toBeTruthy();
	});
});

describe("The same note on paper", () => {
	test("is printed open: nothing there can be clicked", () => {
		render(createElement(PrintProvider, null, note({})));

		expect(screen.getByText("стек вызова")).toBeTruthy();
	});

	test("drops the chevron for the note's own icon", () => {
		const { container } = render(createElement(PrintProvider, null, note({})));

		expect(container.querySelector('[data-icon="chevron-right"]')).toBeNull();
		expect(container.querySelector(`[data-icon="${noteIcons[NoteType.danger]}"]`)).toBeTruthy();
	});

	test("obeys the isPrint prop on its own, for callers that still pass it", () => {
		render(note({ isPrint: true }));

		expect(screen.getByText("стек вызова")).toBeTruthy();
	});
});

describe("A search match inside a collapsed note", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	test("opens the note in the editor, which marks it collapsed on the admonition", () => {
		document.body.innerHTML = `
			<div class="admonition admonition-row admonition-note admonition-collapsed" data-component="note">
				<div class="admonition-heading"><div class="admonition-icon clickable"></div></div>
				<div class="admonition-content"><p class="note-title">Детали</p><p id="found">стек вызова</p></div>
			</div>`;
		const toggle = jest.fn();
		document.querySelector(".admonition-icon").addEventListener("click", toggle);

		noteFoundElementBeforeHighlightHandler(document.getElementById("found"));

		expect(toggle).toHaveBeenCalledTimes(1);
	});

	test("leaves an open note in the editor as it is", () => {
		document.body.innerHTML = `
			<div class="admonition admonition-row admonition-note" data-component="note">
				<div class="admonition-heading"><div class="admonition-icon clickable"></div></div>
				<div class="admonition-content"><p class="note-title">Детали</p><p id="found">стек вызова</p></div>
			</div>`;
		const toggle = jest.fn();
		document.querySelector(".admonition-icon").addEventListener("click", toggle);

		noteFoundElementBeforeHighlightHandler(document.getElementById("found"));

		expect(toggle).not.toHaveBeenCalled();
	});

	test("opens every collapsed note around the match, not only the nearest one", () => {
		document.body.innerHTML = `
			<div class="admonition admonition-collapsed" id="outer">
				<div class="admonition-heading"><div class="admonition-icon clickable"></div></div>
				<div class="admonition-content">
					<div class="admonition admonition-collapsed" id="inner">
						<div class="admonition-heading"><div class="admonition-icon clickable"></div></div>
						<div class="admonition-content"><p id="found">стек вызова</p></div>
					</div>
				</div>
			</div>`;
		const opened: string[] = [];
		for (const icon of document.querySelectorAll(".admonition-icon"))
			icon.addEventListener("click", () => opened.push(icon.closest(".admonition").id));

		noteFoundElementBeforeHighlightHandler(document.getElementById("found"));

		expect(opened).toEqual(["inner", "outer"]);
	});

	test("opens the rendered note of the doc portal", () => {
		const { container } = render(note({ disableRender: false }));

		act(() => noteFoundElementBeforeHighlightHandler(screen.getByText("стек вызова")));

		expect(container.querySelector(".content-hide")).toBeNull();
		expect(container.querySelector('[data-icon="chevron-down"]')).toBeTruthy();
	});
});

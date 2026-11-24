import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror";
import editTreeToRenderTree from "@ext/markdown/core/Parser/EditTreeToRenderTree";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import Highlight from "@ext/markdown/elements/highlight/render/components/Highlight";
import { render } from "@testing-library/react";
import type { JSONContent } from "@tiptap/core";
import { createElement, type ReactNode } from "react";

const highlighted = (text: string, color = "yellow", marks: JSONContent["marks"] = []) => ({
	type: "text",
	text,
	marks: [{ type: "highlight", attrs: { color } }, ...marks],
});

const renderContent = (content: JSONContent[]) => {
	const tree = editTreeToRenderTree({ type: "doc", content: [{ type: "paragraph", content }] }, getSchema());
	return render(
		Renderer(tree, {
			components: {
				highlight: Highlight,
				comment: ({ id, children }: { id: string; children: ReactNode }) =>
					createElement("span", { "data-comment": id }, children),
			},
		}),
	);
};

test("renders one continuous highlight across inline formatting without changing the source", () => {
	const content = [
		highlighted("One "),
		highlighted("bold", "yellow", [{ type: "strong" }]),
		highlighted(", "),
		highlighted("italic", "yellow", [{ type: "em" }]),
		highlighted(" and "),
		highlighted("deleted", "yellow", [{ type: "s" }]),
		highlighted("."),
	];
	const original = JSON.stringify(content);
	const { container } = renderContent(content);
	const spans = container.querySelectorAll("[data-highlight]");

	expect(spans).toHaveLength(1);
	expect(spans[0].textContent).toBe("One bold, italic and deleted.");
	expect(spans[0].querySelector("strong").textContent).toBe("bold");
	expect(spans[0].querySelector("em").textContent).toBe("italic");
	expect(spans[0].querySelector("s").textContent).toBe("deleted");
	expect(JSON.stringify(content)).toBe(original);
});

test("keeps different colors and unhighlighted gaps separate", () => {
	const { container } = renderContent([
		highlighted("yellow"),
		highlighted("green", "green"),
		{ type: "text", text: " gap " },
		highlighted("yellow again"),
	]);
	expect([...container.querySelectorAll("[data-highlight]")].map((node) => node.textContent)).toEqual([
		"yellow",
		"green",
		"yellow again",
	]);
});

test("preserves a comment inside a continuous highlight", () => {
	const { container } = renderContent([
		highlighted("Before "),
		highlighted("commented", "yellow", [{ type: "comment", attrs: { id: "thread-1" } }, { type: "strong" }]),
		highlighted(", after."),
	]);
	const highlight = container.querySelector("[data-highlight]");
	expect(container.querySelectorAll("[data-highlight]")).toHaveLength(1);
	expect(highlight.textContent).toBe("Before commented, after.");
	expect(highlight.querySelector("[data-comment=thread-1] strong").textContent).toBe("commented");
});

test("keeps a hard line break between highlighted runs", () => {
	const { container } = renderContent([highlighted("First"), { type: "hard_break" }, highlighted("Second")]);
	expect(container.querySelectorAll("[data-highlight]")).toHaveLength(2);
	expect(container.querySelector("p > br")).not.toBeNull();
});

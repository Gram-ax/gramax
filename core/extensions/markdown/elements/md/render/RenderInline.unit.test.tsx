import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import RenderInline from "./RenderInline";

describe("Inline markdown", () => {
	test("hydrates the paragraph the server sends", () => {
		const paragraph = (
			<p>
				Collected by <RenderInline node={{ type: "variable", attrs: { value: "Scrum master" } }} />
			</p>
		);
		const container = document.body.appendChild(document.createElement("div"));
		container.innerHTML = renderToString(paragraph);
		const errors: unknown[] = [];

		render(paragraph, { container, hydrate: true, onRecoverableError: (error) => errors.push(error) });

		expect(errors).toEqual([]);
	});
});

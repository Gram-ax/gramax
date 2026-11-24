import lucideIcons from "@dynamicImports/lucide-icons";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { renderToString } from "react-dom/server";
import { CodeBlockCopyButton } from "./CodeBlockCopyButton";

const codeBlock = (
	<TooltipProvider>
		<CodeBlockCopyButton text="npm install" />
	</TooltipProvider>
);

describe("Code block copy button", () => {
	beforeAll(async () => {
		await lucideIcons();
	});

	afterEach(() => {
		Reflect.deleteProperty(navigator, "clipboard");
	});

	test("hydrates the markup of a server without a clipboard, then offers to copy", async () => {
		const container = document.body.appendChild(document.createElement("div"));
		container.innerHTML = renderToString(codeBlock);
		Object.defineProperty(navigator, "clipboard", { value: { writeText: jest.fn() }, configurable: true });
		const errors: unknown[] = [];

		render(codeBlock, { container, hydrate: true, onRecoverableError: (error) => errors.push(error) });

		expect(errors).toEqual([]);
		expect(await screen.findByRole("button")).toBeTruthy();
	});
});

/** biome-ignore-all lint/suspicious/noTemplateCurlyInString: secret placeholder syntax ${NAME.field} */
import lucideIcons from "@dynamicImports/lucide-icons";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { AssistantMarkdown } from "./AssistantMarkdown";

jest.mock("@ext/agent/components/utils/secret/useAgentSecretNames", () => ({
	useAgentSecretNames: () => ["GITHUB"],
}));

jest.mock("hast-util-to-jsx-runtime", () => ({
	...jest.requireActual("hast-util-to-jsx-runtime"),
	toJsxRuntime: () => null,
}));

jest.mock("./AgentChatTooltipProvider", () => ({
	AgentChatTooltipProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const renderMarkdown = (text: string) =>
	render(
		<TooltipProvider>
			<AssistantMarkdown text={text} />
		</TooltipProvider>,
	);

describe("AssistantMarkdown code copy", () => {
	const writeText = jest.fn().mockResolvedValue(undefined);

	beforeAll(async () => {
		await lucideIcons();
	});

	beforeEach(() => {
		writeText.mockClear();
		Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
	});

	afterEach(() => {
		Reflect.deleteProperty(navigator, "clipboard");
	});

	test("copies inline code on click", async () => {
		const { container } = renderMarkdown("Run `npm install` first");

		await waitFor(() => expect(container.querySelector(".inline-code")).toBeTruthy());
		fireEvent.click(container.querySelector(".inline-code"));

		await waitFor(() => expect(writeText).toHaveBeenCalledWith("npm install"));
	});

	test("keeps inline code with a secret copyable and copies the raw reference", async () => {
		const { container } = renderMarkdown("Use `curl -H ${GITHUB.token}` here");

		await waitFor(() => expect(container.querySelector(".inline-code")).toBeTruthy());
		const inlineCode = container.querySelector(".inline-code");
		expect(inlineCode.querySelector("code span")).toBeTruthy();
		fireEvent.click(inlineCode);

		await waitFor(() => expect(writeText).toHaveBeenCalledWith("curl -H ${GITHUB.token}"));
	});

	test("copies a multiline code block with its copy button", async () => {
		renderMarkdown("```ts\nconst a = 1;\nconst b = 2;\n```\n");

		fireEvent.click(await screen.findByRole("button", { name: t("click-to-copy") }));

		await waitFor(() => expect(writeText).toHaveBeenCalledWith("const a = 1;\nconst b = 2;"));
	});
});

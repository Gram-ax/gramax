import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { fragmentLinkHoverPlugin } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverPlugin";
import { FragmentLinkHoverTooltip } from "@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip";
import FragmentLink from "@ext/markdown/elements/fragment-link/render/components/FragmentLink";
import HTMLFragmentLink from "@ext/markdown/elements/fragment-link/render/components/HTMLFragmentLink";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { fireEvent, render } from "@testing-library/react";
import type { Editor } from "@tiptap/core";

const mockApiUrlCreator = new ApiUrlCreator("", "docs", "docs/a.md");

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApiUrlCreator,
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: () => ({ name: "docs" }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: {} },
}));
jest.mock("@core-ui/ContextServices/isMobileService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: false },
}));
jest.mock("@ext/markdown/elementsUtils/editorContext/EditorContext", () => ({
	getEditorContext: jest.fn(() => ({ apiUrlCreator: mockApiUrlCreator, pageDataContext: {} })),
}));
jest.mock("@ext/markdown/elements/fragment-link/edit/logic/FragmentLinkHoverTooltip", () => ({
	FragmentLinkHoverTooltip: jest.fn().mockImplementation(() => ({
		setFragmentId: jest.fn(),
		setComponent: jest.fn(),
		closeComponent: jest.fn(),
	})),
}));

afterEach(() => {
	jest.clearAllMocks();
});

describe("FragmentLink hover scope", () => {
	test("passes workspace scope to FragmentLinkHoverTooltip in read mode", () => {
		const { container } = render(
			<FragmentLink branch="master" id="req" type="workspace">
				Requisites
			</FragmentLink>,
		);

		const text = container.querySelector<HTMLElement>(".fragmentLinkText");
		expect(text.getAttribute("data-fragment-link")).toBe("req");
		expect(text.getAttribute("data-fragment-type")).toBe("workspace");
		expect(text.getAttribute("data-fragment-branch")).toBe("master");

		fireEvent.mouseEnter(text);

		const tooltip = jest.mocked(FragmentLinkHoverTooltip).mock.results.at(-1).value;
		expect(tooltip.setFragmentId).toHaveBeenCalledWith("req", mockApiUrlCreator, "workspace");
		expect(tooltip.setComponent).toHaveBeenCalledWith(text);
	});

	test("passes undefined scope for catalog fragment links in read mode", () => {
		const { container } = render(<FragmentLink id="local">Local</FragmentLink>);

		const text = container.querySelector<HTMLElement>(".fragmentLinkText");
		expect(text.hasAttribute("data-fragment-type")).toBe(false);
		expect(text.hasAttribute("data-fragment-branch")).toBe(false);

		fireEvent.mouseEnter(text);

		const tooltip = jest.mocked(FragmentLinkHoverTooltip).mock.results.at(-1).value;
		expect(tooltip.setFragmentId).toHaveBeenCalledWith("local", mockApiUrlCreator, undefined);
	});

	test("passes workspace scope from DOM attributes in fragmentLinkHoverPlugin", () => {
		const editor = { on: jest.fn() } as unknown as Editor;
		const plugin = fragmentLinkHoverPlugin(editor);
		jest.mocked(getEditorContext).mockReturnValue({
			apiUrlCreator: mockApiUrlCreator,
			pageDataContext: {} as ReturnType<typeof getEditorContext>["pageDataContext"],
		});

		const wrapper = document.createElement("div");
		wrapper.className = "ProseMirror";
		const markEl = document.createElement("span");
		markEl.className = "fragment-link-mark";
		markEl.setAttribute("data-fragment-link", "req");
		markEl.setAttribute("data-fragment-type", "workspace");
		wrapper.appendChild(markEl);
		document.body.appendChild(wrapper);

		try {
			plugin.props.handleDOMEvents.mouseover.call(plugin, null, { target: markEl } as unknown as MouseEvent);
			const tooltip = jest.mocked(FragmentLinkHoverTooltip).mock.results.at(-1).value;
			expect(tooltip.setFragmentId).toHaveBeenCalledWith("req", mockApiUrlCreator, "workspace");
			expect(tooltip.setComponent).toHaveBeenCalledWith(markEl);
		} finally {
			wrapper.remove();
		}
	});

	test("HTMLFragmentLink keeps type and branch data attributes", () => {
		const { container } = render(
			<HTMLFragmentLink branch="master" id="req" type="workspace">
				Requisites
			</HTMLFragmentLink>,
		);

		const span = container.querySelector("span");
		expect(span.getAttribute("data-fragment-link")).toBe("req");
		expect(span.getAttribute("data-fragment-type")).toBe("workspace");
		expect(span.getAttribute("data-fragment-branch")).toBe("master");
	});
});

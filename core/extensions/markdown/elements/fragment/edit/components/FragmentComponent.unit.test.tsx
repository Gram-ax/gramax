import FragmentComponent from "@ext/markdown/elements/fragment/edit/components/FragmentComponent";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";
import type { FragmentError } from "@ext/markdown/elements/fragment/edit/model/types";
import { act, render, screen } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";
import type { ReactNode } from "react";

jest.mock("@ext/markdown/core/element/NodeViewContextableWrapper", () => ({
	NodeViewContextableWrapper: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/useBlockToolbar", () => ({ useBlockToolbar: () => undefined }));
jest.mock("@ext/markdown/elements/comment/edit/components/View/BlockCommentView", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/FragmentActions", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/Tab/FragmentService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { openItem: jest.fn() },
}));
jest.mock("@ext/markdown/elements/fragment/render/components/Fragment", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ content, error }: { content: unknown; error?: FragmentError }) =>
		require("react").createElement("div", { "data-testid": "shown" }, JSON.stringify(content ?? error)),
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/FragmentUpdateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { addUpdateContent: jest.fn(), removeUpdateContent: jest.fn() },
}));

const loading: FragmentError = { reason: "scope-not-ready", id: "req", state: "loading", text: { en: "soon" } };
const failed: FragmentError = { reason: "scope-not-ready", id: "req", state: "failed", text: { en: "not shown" } };

const blockProps = (attrs: Record<string, unknown>) =>
	({ node: { attrs: { id: "req", type: "workspace", content: null, ...attrs } } }) as unknown as NodeViewProps;

const shown = () => screen.getByTestId("shown").textContent;

describe("a fragment block in the editor", () => {
	beforeEach(() => jest.clearAllMocks());

	test("shows what the article read back brings, not what it was shown before", () => {
		const { rerender } = render(<FragmentComponent {...blockProps({ error: loading })} />);
		expect(shown()).toBe(JSON.stringify(loading));

		rerender(<FragmentComponent {...blockProps({ error: failed })} />);
		expect(shown()).toBe(JSON.stringify(failed));
		rerender(<FragmentComponent {...blockProps({ content: [{ type: "text", text: "Req text" }], error: null })} />);
		expect(shown()).toBe('[{"type":"text","text":"Req text"}]');
	});

	test("keeps an update of the fragment service until the article is read back", () => {
		const { rerender } = render(<FragmentComponent {...blockProps({ error: loading })} />);
		const [[, show]] = jest.mocked(FragmentUpdateService.addUpdateContent).mock.calls;

		act(() => show({ content: [{ type: "text", text: "Updated text" }] }));
		expect(shown()).toBe('[{"type":"text","text":"Updated text"}]');
		rerender(<FragmentComponent {...blockProps({ error: loading, comment: { id: "c1" } })} />);
		expect(shown()).toBe('[{"type":"text","text":"Updated text"}]');

		rerender(<FragmentComponent {...blockProps({ error: failed })} />);
		expect(shown()).toBe(JSON.stringify(failed));
	});
});

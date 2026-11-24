import ImageMenuButton from "@ext/markdown/elements/image/edit/components/ImageMenuButton";
import createArticleImages from "@ext/markdown/elements/image/edit/logic/createArticleImages";
import createImages from "@ext/markdown/elements/image/edit/logic/createImages";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type { ChangeEventHandler, ReactNode } from "react";

jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { fileName: "article" } },
}));
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: {} },
}));
jest.mock("@core-ui/ContextServices/ButtonStateService/ButtonStateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCurrentAction: () => ({ disabled: false, isActive: false }) },
}));
jest.mock("@ext/markdown/elements/image/edit/logic/createImages", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@ext/markdown/elements/image/edit/logic/createArticleImages", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@components/Atoms/InputFile", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children, onChange }: { children: ReactNode; onChange: ChangeEventHandler<HTMLInputElement> }) =>
		require("react").createElement(
			"div",
			{},
			children,
			require("react").createElement("input", { type: "file", onChange }),
		),
}));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenuRadioGroup: ({ children }: { children: ReactNode }) => children,
	DropdownMenuRadioItem: ({ children, disabled }: { children: ReactNode; disabled?: boolean }) =>
		require("react").createElement("div", { "data-testid": "item", "data-disabled": String(!!disabled) }, children),
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

describe("the image button in the insert menu", () => {
	test("renders without an editor instead of taking the article down", () => {
		render(<ImageMenuButton editor={null as unknown as Editor} />);

		expect(screen.getByTestId("item").dataset.disabled).toBe("true");
	});

	test("stays enabled when the editor is there", () => {
		render(<ImageMenuButton editor={{ view: {} } as unknown as Editor} />);

		expect(screen.getByTestId("item").dataset.disabled).toBe("false");
	});
});

test.each([true, false, undefined])("uses the image entry point for the editor title setting: %s", async (hasTitle) => {
	jest.mocked(createImages).mockClear();
	jest.mocked(createArticleImages).mockClear();
	const editor = { view: {}, storage: { editorContext: { hasTitle } } } as unknown as Editor;
	const { container } = render(<ImageMenuButton editor={editor} />);
	const file = new File(["x"], "x.png", { type: "image/png" });
	fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });
	const expected = hasTitle === false ? createImages : createArticleImages;
	const other = hasTitle === false ? createArticleImages : createImages;
	await waitFor(() => expect(expected).toHaveBeenCalledWith([file], editor.view, "article", {}));
	expect(other).not.toHaveBeenCalled();
});

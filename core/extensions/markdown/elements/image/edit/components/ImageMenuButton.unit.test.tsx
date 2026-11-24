import ImageMenuButton from "@ext/markdown/elements/image/edit/components/ImageMenuButton";
import { render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type { ReactNode } from "react";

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
	default: jest.fn(),
}));
jest.mock("@components/Atoms/InputFile", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => children,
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

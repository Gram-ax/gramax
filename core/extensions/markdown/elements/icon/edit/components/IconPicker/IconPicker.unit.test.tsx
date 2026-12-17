import { IconPicker } from "@ext/markdown/elements/icon/edit/components/IconPicker/IconPicker";
import { render, screen } from "@testing-library/react";

jest.mock("@ext/markdown/elements/icon/logic/hooks/useIconPicker", () => ({
	useIconPicker: () => ({ icons: [], categories: {} }),
}));

jest.mock("@ext/markdown/elements/icon/logic/stores/EmojiDataStore", () => ({
	useEmojiData: () => ({}),
	updateLastUsedEmojis: jest.fn(),
}));

jest.mock("@ext/markdown/elements/icon/edit/components/IconPicker/Icon/IconPickerVirtualList", () => ({
	IconPickerVirtualList: () => <div data-testid="virtual-list" />,
}));

jest.mock("@ext/markdown/elements/icon/edit/components/IconPicker/IconPickerToggleGroup", () => ({
	IconPickerToggleGroup: () => <div />,
}));

jest.mock("@ext/markdown/elements/icon/edit/components/IconPicker/IconPickerSearchBar", () => ({
	IconPickerSearchBar: () => <div />,
}));

describe("IconPicker", () => {
	const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");

	afterEach(() => {
		if (originalOffsetHeight) {
			Object.defineProperty(HTMLElement.prototype, "offsetHeight", originalOffsetHeight);
		}
		jest.restoreAllMocks();
	});

	test("locks height to untransformed offsetHeight instead of scaled bounding rect", () => {
		Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
			configurable: true,
			get: () => 316,
		});
		jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			width: 260.3,
			height: 300.2,
			top: 0,
			left: 0,
			right: 260.3,
			bottom: 300.2,
			x: 0,
			y: 0,
			toJSON: () => ({}),
		});

		render(<IconPicker data-testid="icon-picker" />);

		expect(screen.getByTestId("icon-picker").style.height).toBe("316px");
	});
});

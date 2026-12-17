// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { CopyArticleLinkTrigger } from "./CopyArticleLinkTrigger";

const mockTryCopyToClipboard = jest.fn();

jest.mock("@core-ui/hooks/useShareUrl", () => ({
	useShareUrl: (path: string) => `https://editor.example/${path.replace(/^\/+/, "")}`,
}));
jest.mock("@core-ui/utils/clipboard", () => ({
	tryCopyToClipboard: (...args: unknown[]) => mockTryCopyToClipboard(...args),
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect?: () => void }) => (
		<button onClick={onSelect} type="button">
			{children}
		</button>
	),
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));

describe("CopyArticleLinkTrigger", () => {
	beforeEach(() => {
		mockTryCopyToClipboard.mockReset();
	});

	test("copies the article share link directly on select", () => {
		render(<CopyArticleLinkTrigger pathname="/catalog/section/article" />);

		fireEvent.click(screen.getByRole("button", { name: "catalog.share.menu.article" }));

		expect(mockTryCopyToClipboard).toHaveBeenCalledTimes(1);
		expect(mockTryCopyToClipboard).toHaveBeenCalledWith("https://editor.example/catalog/section/article");
	});
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { ProcessedMark } from "./ProcessedMark";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string, params?: { name?: string }) => (params?.name ? `${key}:${params.name}` : key),
}));
jest.mock("@components/Atoms/Date", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ date }: { date: string }) => <time>{date}</time>,
}));
jest.mock("@ui-kit/Tooltip", () => ({
	Tooltip: ({ children }: { children: React.ReactNode }) => <div data-testid="tooltip">{children}</div>,
	TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipContent: ({ children }: { children: React.ReactNode }) => <div data-testid="tip">{children}</div>,
	TooltipTitle: ({ children }: { children: React.ReactNode }) => <b>{children}</b>,
	TooltipText: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

const MARK = { processedAt: "2026-11-27T10:00:00.000Z", processedBy: { name: "Anna" } };
const onMark = async () => true;

describe("ProcessedMark", () => {
	test.each(["icon", "button"] as const)("names who set the mark and when in the tooltip of the %s", (view) => {
		render(<ProcessedMark mark={MARK} onMark={onMark} processed view={view} />);

		expect(screen.getByTestId("tip").textContent).toBe(
			"article.feedback.comments.processed-by:Anna2026-11-27T10:00:00.000Z",
		);
	});

	test("asks to mark in the tooltip of the icon while the mark is stale or unset", () => {
		render(<ProcessedMark mark={MARK} onMark={onMark} processed={false} view="icon" />);

		expect(screen.getByTestId("tip").textContent).toBe("article.feedback.comments.mark-processed");
	});

	test("gives the button no tooltip until the mark is set", () => {
		render(<ProcessedMark mark={MARK} onMark={onMark} processed={false} view="button" />);

		expect(screen.queryByTestId("tip")).toBeNull();
	});

	test.each([true, false])(
		"says the state in words on the button, «Не обработано» or «Обработано», pressed = %s",
		(processed) => {
			render(<ProcessedMark mark={MARK} onMark={onMark} processed={processed} view="button" />);

			const name = processed ? "article.feedback.comments.processed" : "article.feedback.comments.not-processed";
			const button = screen.getByRole("button", { name });
			expect(button.getAttribute("aria-pressed")).toBe(String(processed));
			expect(screen.queryByRole("checkbox")).toBeNull();
		},
	);

	test("flips the mark from the button and locks it while it saves", async () => {
		let finish: (saved: boolean) => void = () => {};
		const mark = jest.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
		render(<ProcessedMark onMark={mark} processed={false} view="button" />);

		fireEvent.click(screen.getByRole("button"));

		expect(mark).toHaveBeenCalledWith(true);
		expect(screen.getByRole("button")).toHaveProperty("disabled", true);
		await act(async () => finish(true));
		expect(screen.getByRole("button")).toHaveProperty("disabled", false);
	});
});

import type { ArticleRatingState } from "@ext/enterprise/feedback/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { RatingRow } from "./RatingRow";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

type Rating = {
	state?: ArticleRatingState;
	mine: number | null;
	thanked: boolean;
	asking: boolean;
	saving: boolean;
};

const SCALE = { kind: "scale", explainUpTo: 2 } as const;
const YES_NO = { kind: "yes-no", explainUpTo: 0 } as const;

const mockRate = jest.fn();
const mockExplain = jest.fn();
let mockRating: Rating;
jest.mock("@ext/enterprise/feedback/logic/useArticleRating", () => ({
	useArticleRating: () => ({ ...mockRating, rate: mockRate, explain: mockExplain }),
}));

const rendered = (rating: Partial<Rating>) => {
	mockRating = {
		state: { kind: "ready", rating: SCALE, mine: null },
		mine: null,
		thanked: false,
		asking: false,
		saving: false,
		...rating,
	};
	return render(
		<TooltipProvider>
			<RatingRow />
		</TooltipProvider>,
	);
};

const scale = () => screen.getByRole("slider");
// The stars are buttons hidden from assistive technology: the slider around them carries the value.
const star = (value: number) => scale().querySelectorAll("button")[value - 1];

beforeEach(() => jest.clearAllMocks());

describe("RatingRow", () => {
	test("draws nothing until the state is known, and nothing when there is nothing to show", () => {
		expect(rendered({ state: undefined }).container.innerHTML).toBe("");
		expect(rendered({ state: { kind: "off" } }).container.innerHTML).toBe("");
	});

	test("asks a guest to sign in instead of offering the scale", () => {
		rendered({ state: { kind: "guest" } });

		expect(screen.getByText("article.feedback.sign-in")).toBeTruthy();
		expect(screen.queryByRole("slider")).toBeNull();
	});

	test("offers five stars, none chosen, before the reader has rated", () => {
		rendered({});

		expect(screen.getByText("article.feedback.rating.question")).toBeTruthy();
		expect(scale().querySelectorAll("button")).toHaveLength(5);
		expect(scale().getAttribute("aria-valuenow")).toBeNull();
		expect(screen.queryByText("article.feedback.rating.thanks")).toBeNull();
	});

	test("marks the reader's last mark as chosen", () => {
		rendered({ mine: 4 });

		expect(scale().getAttribute("aria-valuenow")).toBe("4");
	});

	test("sends the mark that was pressed", () => {
		rendered({});

		fireEvent.click(star(2));

		expect(mockRate.mock.calls).toEqual([[2]]);
	});

	test("keeps the mark when the chosen star is pressed again", () => {
		rendered({ mine: 3 });

		fireEvent.click(star(3));

		expect(mockRate).not.toHaveBeenCalled();
	});

	test("thanks the reader after a mark", () => {
		rendered({ mine: 5, thanked: true });

		expect(screen.getByText("article.feedback.rating.thanks")).toBeTruthy();
		expect(screen.queryByText("article.feedback.rating.question")).toBeNull();
	});

	test("shows the mark under the pointer in grey and the chosen mark in the dark colour", () => {
		rendered({ mine: 4 });
		const filled = (tone: string) => scale().querySelectorAll(`.${tone}`).length;

		fireEvent.pointerMove(star(2));

		expect([filled("text-muted.overflow-hidden"), filled("text-primary-accent")]).toEqual([2, 0]);

		fireEvent.pointerLeave(scale());

		expect([filled("text-muted.overflow-hidden"), filled("text-primary-accent")]).toEqual([0, 4]);
	});

	test("locks the stars while a mark is being saved", () => {
		rendered({ saving: true });

		expect([...scale().querySelectorAll("button")].every((item) => item.hasAttribute("disabled"))).toBe(true);
	});

	test("offers a yes and a no instead of the stars when the workspace rates by yes or no", () => {
		rendered({ state: { kind: "ready", rating: YES_NO, mine: null }, mine: 1 });

		expect(screen.getByText("article.feedback.rating.question-yes-no")).toBeTruthy();
		expect(screen.queryByRole("slider")).toBeNull();
		expect(screen.getByRole("button", { name: "article.feedback.rating.yes" }).getAttribute("aria-pressed")).toBe(
			"true",
		);

		fireEvent.click(screen.getByRole("button", { name: "article.feedback.rating.no" }));

		expect(mockRate.mock.calls).toEqual([[0]]);
	});

	test("asks what is wrong after a low mark and sends what the reader wrote", async () => {
		rendered({ mine: 2, thanked: true, asking: true });
		const field = await screen.findByPlaceholderText("article.feedback.rating.reason.placeholder");

		fireEvent.change(field, { target: { value: "  Нет примера  " } });
		fireEvent.click(screen.getByRole("button", { name: "article.feedback.rating.reason.send" }));

		expect(mockExplain.mock.calls).toEqual([["Нет примера"]]);
	});

	test("asks nothing while there is no low mark to explain", () => {
		rendered({ mine: 4, thanked: true });

		expect(screen.queryByPlaceholderText("article.feedback.rating.reason.placeholder")).toBeNull();
	});
});

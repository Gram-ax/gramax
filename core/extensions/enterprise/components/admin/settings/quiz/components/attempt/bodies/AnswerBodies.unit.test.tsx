// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers

import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { DateBody } from "./DateBody";
import { MatrixBody } from "./MatrixBody";
import { NumberBody } from "./NumberBody";
import { RankingBody } from "./RankingBody";
import { SelectBody } from "./SelectBody";
import { TextBody } from "./TextBody";
import { UserBody } from "./UserBody";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string, values?: Record<string, string | number>) =>
		values ? `${key} ${Object.values(values).join(" ")}` : key,
	pluralize: (count: number) => `${count}`,
}));

const question = (extra: Partial<QuizStoredQuestion>): QuizStoredQuestion => ({
	id: "q",
	title: "Q",
	type: "one",
	answers: [],
	...extra,
});

const view = (ui: React.ReactElement) => render(<TooltipProvider>{ui}</TooltipProvider>);

describe("attempt answer bodies", () => {
	it("shows a multiple select as badges", () => {
		const q = question({
			type: "select",
			multiple: true,
			answers: [
				{ id: "a", title: "Alpha", correct: null },
				{ id: "b", title: "Beta", correct: null },
				{ id: "c", title: "Gamma", correct: null },
			],
		});
		view(<SelectBody question={q} values={{ a: true, c: true }} />);
		expect(screen.getByText("Alpha")).toBeTruthy();
		expect(screen.getByText("Gamma")).toBeTruthy();
		expect(screen.queryByText("Beta")).toBeNull();
	});

	it("shows a text answer in a field", () => {
		view(
			<TextBody
				question={question({ type: "text", answers: [{ id: "t", title: "", correct: null }] })}
				values={{ t: "hello" }}
			/>,
		);
		expect(screen.getByText("hello")).toBeTruthy();
	});

	it("shows the length of a date range", () => {
		view(<DateBody question={question({ type: "date" })} values={{ d: "2026-10-01/2026-10-03" }} />);
		expect(screen.getByText(/^· 3$/)).toBeTruthy();
	});

	it("shows employees as compact chips with initials, name and email", () => {
		view(<UserBody users={[{ name: "Ivan Petrov", email: "ivan@test.com" }]} />);
		expect(screen.getByText("IP")).toBeTruthy();
		expect(screen.getByText("Ivan Petrov")).toBeTruthy();
		expect(screen.getByText("ivan@test.com")).toBeTruthy();
	});

	it("shows the correct number with its tolerance under a wrong answer only", () => {
		const q = question({
			type: "number",
			correctValue: 20,
			tolerance: 5,
			answers: [{ id: "v", title: "", correct: null }],
		});
		const { unmount } = view(
			<NumberBody question={q} result={{ questionId: "q", isCorrect: false }} values={{ v: 3 }} />,
		);
		expect(screen.getByText(/20 ± 5/)).toBeTruthy();
		unmount();
		view(<NumberBody question={q} result={{ questionId: "q", isCorrect: true }} values={{ v: 20 }} />);
		expect(screen.queryByText(/20 ± 5/)).toBeNull();
		expect(screen.getByText("20").className).toContain("text-status-success");
	});

	it("marks ranking items by their correct place and shows the right place for wrong ones", () => {
		const q = question({
			type: "ranking",
			answers: [
				{ id: "a", title: "Alpha", correct: null },
				{ id: "b", title: "Beta", correct: null },
			],
		});
		view(
			<RankingBody
				question={q}
				result={{ questionId: "q", isCorrect: false, correctValues: { a: 1, b: 2 } }}
				values={{ a: 2, b: 1 }}
			/>,
		);
		expect(screen.getByText("Beta").className).toContain("text-status-error");
		expect(screen.getAllByText(/correct-place/)).toHaveLength(2);
	});

	it("shows the chosen column per matrix row and the correct one for wrong rows", () => {
		const q = question({
			type: "matrix",
			columns: [
				{ id: "c1", title: "Bad" },
				{ id: "c2", title: "Good" },
			],
			answers: [
				{ id: "r1", title: "Search", correct: null },
				{ id: "r2", title: "Editor", correct: null },
			],
		});
		view(
			<MatrixBody
				question={q}
				result={{ questionId: "q", isCorrect: false, correctValues: { r1: "c2", r2: "c2" } }}
				values={{ r1: "c2", r2: "c1" }}
			/>,
		);
		expect(screen.getByText("Search")).toBeTruthy();
		expect(screen.getByText("Good").className).toContain("text-status-success");
		expect(screen.getByText("Bad").className).toContain("text-status-error");
		expect(screen.getByText("(Good)")).toBeTruthy();
	});
});

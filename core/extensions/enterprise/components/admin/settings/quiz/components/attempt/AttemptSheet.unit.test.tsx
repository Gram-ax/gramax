import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { AttemptSheet } from "./AttemptSheet";

const mockGet = jest.fn();

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ getQuizDetailedUserAnswers: mockGet }),
}));

const attempt = { id: 5, userMail: "a@b.c", title: "Test", isSurvey: false };
const data = {
	createdAt: new Date("2026-11-01T10:02:00Z"),
	startedAt: new Date("2026-11-01T10:00:00Z"),
	timedOut: true,
	successful: true,
	score: 1,
	questions: [{ id: "q1", title: "Вопрос один", type: "one", answers: [{ id: "a", title: "Да", correct: true }] }],
	answers: [{ questionId: "q1", answersIds: { a: true } }],
};

const renderSheet = () =>
	render(
		<TooltipProvider>
			<AttemptSheet attempt={attempt} onClose={() => {}} />
		</TooltipProvider>,
	);

describe("AttemptSheet", () => {
	it("shows a loader and then the answers without rendering the list early", async () => {
		let resolve: (value: unknown) => void = () => {};
		mockGet.mockReturnValue(new Promise((r) => (resolve = r)));
		renderSheet();
		expect(screen.queryByText("Вопрос один")).toBeNull();
		await act(async () => resolve(data));
		expect(await screen.findByText("Вопрос один")).toBeTruthy();
	});

	it("shows an error with a retry instead of throwing when the request fails", async () => {
		mockGet.mockRejectedValue(new Error("boom"));
		renderSheet();
		expect(await screen.findByRole("button", { name: /Повторить|Try again/ })).toBeTruthy();
	});
});

it("loads timeout and duration independently of siblings", async () => {
	mockGet.mockResolvedValue(data);
	renderSheet();
	expect(await screen.findByText(/Время вышло|Time expired/)).toBeTruthy();
	expect(screen.getByText(/2:00/)).toBeTruthy();
	expect(screen.queryByText(/Тест пройден|Test passed/)).toBeNull();
});
it("switches completion metadata with the selected attempt", async () => {
	mockGet.mockImplementation(async (id) =>
		id === 5 ? data : { ...data, timedOut: false, successful: false, createdAt: new Date("2026-11-01T10:01:00Z") },
	);
	const attempts = [5, 6].map((id, i) => ({
		id,
		no: i + 1,
		of: 2,
		createdAt: data.createdAt,
		startedAt: data.startedAt,
		timedOut: id === 5,
		versionNumber: 1,
	}));
	render(
		<TooltipProvider>
			<AttemptSheet attempt={{ ...attempt, attempts }} onClose={() => {}} />
		</TooltipProvider>,
	);
	expect(await screen.findByText(/2:00/)).toBeTruthy();
	fireEvent.click(screen.getByRole("radio", { name: /2/ }));
	expect(await screen.findByText(/1:00/)).toBeTruthy();
	expect(screen.queryByText(/Время вышло|Time expired/)).toBeNull();
});

import { type AttemptCardInput, deriveAttemptCard } from "@ext/quiz/logic/deriveAttemptCard";

jest.mock("@ext/localization/locale/translate", () => ({
	pluralize: (count: number, forms: { many: string }) => `${count} ${forms.many}`,
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: (key: string, values?: Record<string, string | number>) =>
		values ? `${key} ${Object.values(values).join("/")}` : key,
}));

const input = (overrides: Partial<AttemptCardInput> = {}, state: Partial<AttemptCardInput["state"]> = {}) => ({
	settings: {},
	limits: { timed: false, restricted: false },
	total: 3,
	answered: 0,
	outcome: null,
	...overrides,
	state: {
		phase: "active" as const,
		attempt: null,
		attemptsLeft: null,
		submitReason: null,
		errorCode: null,
		draftStatus: "saved" as const,
		busy: false,
		result: null,
		...state,
	},
});

test("an unlimited quiz hides the header even after a failed manual submit", () => {
	const card = deriveAttemptCard(input({}, { errorCode: "offline", submitReason: "manual" }));
	expect(card).toBeNull();
});

test("an unlimited quiz shows the header on initial load error", () => {
	const card = deriveAttemptCard(input({}, { phase: "error", errorCode: "offline" }));
	expect(card?.error).toBe(true);
	expect(card?.action).toBe("resync");
});

test("a restricted quiz shows the submit error in red", () => {
	const card = deriveAttemptCard(
		input({ limits: { timed: true, restricted: true } }, { errorCode: "offline", submitReason: "timeout" }),
	);
	expect(card?.error).toBe(true);
	expect(card?.action).toBe("retry-submit");
});

test("a finished quiz hides the header", () => {
	const card = deriveAttemptCard(input({ limits: { timed: true, restricted: true } }, { phase: "finished" }));
	expect(card).toBeNull();
});

test.each([undefined, false])("without retakes (canRetake %p) the attempt reads 1 of 1", (canRetake) => {
	const card = deriveAttemptCard(
		input(
			{ settings: { timeLimit: 5, canRetake, maxAttempts: 3 }, limits: { timed: true, restricted: true } },
			{ phase: "ready", attemptsLeft: 1 },
		),
	);
	expect(card?.subtitle?.[0]).toEqual({ label: "quiz.attempt.fact.attempt", value: "quiz.attempt.of 1/1" });
	expect(card?.action).toBe("start");
});

test("exhausted attempts before finishing show the exhausted header without retake", () => {
	const card = deriveAttemptCard(
		input(
			{
				limits: { timed: false, restricted: true },
				outcome: { title: "passed", tone: "success", icon: "circle-check" },
			},
			{ phase: "exhausted", attemptsLeft: 0 },
		),
	);
	expect(card?.title).toBe("quiz.attempt.exhausted");
	expect(card?.tone).toBe("error");
	expect(card?.action).toBeUndefined();
	expect(card?.subtitle).toEqual([{ label: "passed" }]);
});

test("a finished quiz hides the header even when attempts are exhausted", () => {
	const card = deriveAttemptCard(
		input(
			{
				limits: { timed: false, restricted: true },
				outcome: { title: "passed", tone: "success", icon: "circle-check" },
			},
			{ phase: "finished", attemptsLeft: 0 },
		),
	);
	expect(card).toBeNull();
});

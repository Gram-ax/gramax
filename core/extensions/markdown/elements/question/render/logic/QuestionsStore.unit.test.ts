import {
	applyVisibility,
	createQuestionsStore,
	getInitialSelectedAnswers,
	type StoredQuestion,
} from "./QuestionsStore";

const q = (over: Partial<StoredQuestion>): StoredQuestion =>
	({
		id: "q",
		order: 0,
		title: "",
		type: "select",
		answers: { a: { id: "a", value: false }, b: { id: "b", value: false } },
		selectedAnswers: {},
		...over,
	}) as StoredQuestion;

describe("QuestionsStore", () => {
	test("ranking without a count includes all options even with a legacy minimum", () => {
		const store = createQuestionsStore({ q: q({ type: "ranking", ...{ minRanked: 1 } }) });
		store.getState().restoreDraft({ q: { a: 1 } }, false);
		expect(store.getState().questions.q.selectedAnswers).toEqual({ a: 1, b: 2 });
	});

	test("select without multiple keeps one answer, with multiple keeps both", () => {
		const single = createQuestionsStore({ q: q({}) });
		single.getState().selectAnswer("q", "a", true);
		single.getState().selectAnswer("q", "b", true);
		expect(single.getState().questions.q.selectedAnswers).toEqual({ b: true });

		const multi = createQuestionsStore({ q: q({ multiple: true }) });
		multi.getState().selectAnswer("q", "a", true);
		multi.getState().selectAnswer("q", "b", true);
		expect(multi.getState().questions.q.selectedAnswers).toEqual({ a: true, b: true });
	});

	test("empty date and empty employee list leave the question unanswered", () => {
		const store = createQuestionsStore({ q: q({ type: "user", answers: { u: { id: "u", value: false } } }) });
		store.getState().replaceSelectedAnswers("q", { u: [{ name: "И", email: "i@x" }] });
		store.getState().replaceSelectedAnswers("q", { u: [] });
		expect(store.getState().questions.q.selectedAnswers).toEqual({});
		store.getState().replaceSelectedAnswers("q", { u: "" });
		expect(store.getState().questions.q.selectedAnswers).toEqual({});
	});

	test("a date question starts with today unless something was stored", () => {
		const date = q({ type: "date", answers: { d: { id: "d", value: false } } });
		expect(getInitialSelectedAnswers(date, {}, "2026-10-09")).toEqual({ d: "2026-10-09" });
		expect(getInitialSelectedAnswers(date, { d: "2026-01-01" }, "2026-10-09")).toEqual({ d: "2026-01-01" });
		expect(getInitialSelectedAnswers(q({}), {}, "2026-10-09")).toEqual({});
	});

	describe("drops stored values that do not fit the question type", () => {
		const loaded = (question: StoredQuestion, stored: unknown) => {
			const store = createQuestionsStore({ q: question });
			store.getState().restoreDraft({ q: stored }, false);
			return store.getState().questions.q.selectedAnswers;
		};

		test("options keep only booleans", () => {
			expect(loaded(q({}), { a: true, b: "yes" })).toEqual({ a: true });
			expect(loaded(q({ type: "many" }), { a: [{ email: "i@x", name: "И" }], b: true })).toEqual({ b: true });
		});

		test("text keeps only strings", () => {
			const text = q({ type: "text", answers: { t: { id: "t", value: "" } } });
			expect(loaded(text, { t: true })).toEqual({});
			expect(loaded(text, { t: "ответ" })).toEqual({ t: "ответ" });
		});

		test("date keeps only YYYY-MM-DD and falls back to today", () => {
			const date = q({ type: "date", answers: { d: { id: "d", value: "" } } });
			const today = getInitialSelectedAnswers(date, {}, "2026-10-09");
			expect(today).toEqual({ d: "2026-10-09" });
			expect(getInitialSelectedAnswers(date, { d: "not-a-date" }, "2026-10-09")).toEqual(today);
			expect(getInitialSelectedAnswers(date, { d: [{ email: "i@x", name: "И" }] }, "2026-10-09")).toEqual(today);
		});

		test("user keeps only a list of {email, name}", () => {
			const user = q({ type: "user", answers: { u: { id: "u", value: false } } });
			expect(loaded(user, { u: "Иван" })).toEqual({});
			expect(loaded(user, { u: [{ email: "i@x" }] })).toEqual({});
			expect(loaded(user, { u: [{ email: "i@x", name: "И" }] })).toEqual({ u: [{ email: "i@x", name: "И" }] });
		});

		test("a stored value that is not an object is ignored", () => {
			expect(loaded(q({}), "broken")).toEqual({});
			expect(loaded(q({}), null)).toEqual({});
		});

		test("a question type this version does not know drops stored answers instead of throwing", () => {
			expect(loaded(q({ type: "rating" as never }), { a: true })).toEqual({});
		});
	});

	test("a period has no default and keeps only a valid stored period", () => {
		const period = {
			id: "q",
			order: 0,
			title: "",
			type: "date",
			range: true,
			answers: { d: { id: "d", value: "" } },
			selectedAnswers: {},
		} as StoredQuestion;
		expect(getInitialSelectedAnswers(period, {}, "2026-10-09")).toEqual({});
		expect(getInitialSelectedAnswers(period, { d: "2026-10-09" }, "2026-10-09")).toEqual({});
		expect(getInitialSelectedAnswers(period, { d: "2026-10-09/2026-10-15" }, "2026-10-09")).toEqual({
			d: "2026-10-09/2026-10-15",
		});
	});
});

const base = { title: "", answers: {}, selectedAnswers: {} };
const conditional = {
	city: {
		...base,
		id: "city",
		order: 0,
		type: "one" as const,
		answers: { msk: { id: "msk", value: false }, kzn: { id: "kzn", value: false } },
		selectedAnswers: { kzn: true },
	},
	visit: {
		...base,
		id: "visit",
		order: 1,
		type: "date" as const,
		showIf: ["kzn"],
		answers: { d: { id: "d", value: false } },
		selectedAnswers: { d: "2026-10-01" },
	},
} as unknown as Record<string, StoredQuestion>;

describe("applyVisibility", () => {
	it("clears answers of a question that becomes hidden", () => {
		const shown = applyVisibility(conditional, null, "2026-10-12");
		const hidden = applyVisibility(
			{ ...shown.questions, city: { ...shown.questions.city, selectedAnswers: { msk: true } } },
			shown.visibility,
			"2026-10-12",
		);
		expect(hidden.questions.visit.selectedAnswers).toEqual({});
	});

	it("restores the date default when a question is shown again", () => {
		const hiddenCity = { ...conditional.city, selectedAnswers: { msk: true } };
		const hidden = applyVisibility({ ...conditional, city: hiddenCity }, null, "2026-10-12");
		const shown = applyVisibility(
			{ ...hidden.questions, city: { ...hiddenCity, selectedAnswers: { kzn: true } } },
			hidden.visibility,
			"2026-10-12",
		);
		expect(shown.questions.visit.selectedAnswers).toEqual({ d: "2026-10-12" });
	});

	it("keeps the same question object when nothing changed", () => {
		const first = applyVisibility(conditional, null, "2026-10-12");
		const second = applyVisibility(first.questions, first.visibility, "2026-10-12");
		expect(second.questions.city).toBe(first.questions.city);
	});
});

describe("QuestionsStore visibility", () => {
	it("evaluates conditions in document order, not in key order", () => {
		const parent = q({
			id: "12",
			order: 0,
			type: "one",
			answers: { msk: { id: "msk", value: false }, kzn: { id: "kzn", value: false } },
		});
		const child = q({ id: "1", order: 1, type: "text", showIf: ["msk"], answers: { t: { id: "t", value: "" } } });
		const store = createQuestionsStore({ "12": parent, "1": child });

		store.getState().selectAnswer("12", "msk", true);

		expect(store.getState().visibility.questions.has("1")).toBe(true);
	});

	it("drops a selected option that becomes hidden", () => {
		const city = q({
			id: "city",
			order: 0,
			type: "one",
			answers: { msk: { id: "msk", value: false }, kzn: { id: "kzn", value: false } },
		});
		const office = q({
			id: "office",
			order: 1,
			type: "many",
			answers: {
				o1: { id: "o1", value: false, showIf: ["msk"] },
				o2: { id: "o2", value: false },
			},
		});
		const store = createQuestionsStore({ city, office });
		store.getState().selectAnswer("city", "msk", true);
		store.getState().selectAnswer("office", "o1", true);
		store.getState().selectAnswer("office", "o2", true);

		store.getState().selectAnswer("city", "kzn", true);

		expect(store.getState().questions.office.selectedAnswers).toEqual({ o2: true });
	});

	it("clears a hidden question", () => {
		const store = createQuestionsStore(conditional);
		store.getState().restoreDraft({ city: { kzn: true }, visit: { d: "2026-10-01" } }, false);
		expect(store.getState().questions.visit.selectedAnswers).toEqual({ d: "2026-10-01" });

		store.getState().selectAnswer("city", "msk", true);

		expect(store.getState().questions.visit.selectedAnswers).toEqual({});
	});
});

describe("persisted quiz result", () => {
	test("replaces all late local input with the server's empty timed result", () => {
		const store = createQuestionsStore({ q: q({}) });
		store.getState().selectAnswer("q", "a", true);
		store.getState().restoreStoredAnswers({ passed: false, questions: [], selectedAnswers: [], timedOut: true });
		expect(store.getState().questions.q.selectedAnswers).toEqual({});
		expect(store.getState().state).toMatchObject({ type: "finished", passed: false });
	});
});

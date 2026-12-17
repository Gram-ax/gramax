import type { QuizFormSummary, QuizFormVersionSummary } from "../types/QuizComponentTypes";
import { filterForms, flattenForms } from "./formRows";

const version = (hash: string, firstAnswerAt: string, latestAt = firstAnswerAt): QuizFormVersionSummary => ({
	hash,
	firstAnswerAt,
	latestAt,
	technicalVersions: 1,
	questionsCount: 5,
	answers: 3,
	participants: 2,
	lastAnswerAt: firstAnswerAt,
});

const form = (articleId: number, title: string, mode: "test" | "survey", versions: QuizFormVersionSummary[]) =>
	({
		articleId,
		title,
		mode,
		catalogName: null,
		articlePath: null,
		questionsCount: 5,
		answers: 3,
		participants: 2,
		lastAnswerAt: null,
		versions,
	}) satisfies QuizFormSummary;

const safety = form(1, "Охрана труда", "test", [
	version("old", "2026-09-01T10:00:00Z"),
	version("new", "2026-10-01T10:00:00Z"),
	version("mid", "2026-09-15T10:00:00Z"),
]);
const feedback = form(2, "Оценка курса", "survey", [version("only", "2026-09-05T10:00:00Z")]);

describe("filterForms", () => {
	it("matches the title case-insensitively and ignores surrounding spaces", () => {
		expect(filterForms([safety, feedback], { search: "  ОХРАНА ", types: [] })).toEqual([safety]);
	});

	it("keeps only the chosen types", () => {
		expect(filterForms([safety, feedback], { search: "", types: ["survey"] })).toEqual([feedback]);
	});

	it("applies search and type together", () => {
		expect(filterForms([safety, feedback], { search: "курса", types: ["test"] })).toEqual([]);
	});
});

describe("flattenForms", () => {
	it("gives one row per collapsed form", () => {
		const rows = flattenForms([safety, feedback], new Set());
		expect(rows.map((row) => row.key)).toEqual(["form-1", "form-2"]);
		expect(rows.every((row) => row.kind === "form" && !row.expanded)).toBe(true);
	});

	it("puts versions of an expanded form under it, newest first, marking the newest current", () => {
		const rows = flattenForms([safety, feedback], new Set([1]));
		expect(rows.map((row) => row.key)).toEqual([
			"form-1",
			"version-1-new",
			"version-1-mid",
			"version-1-old",
			"form-2",
		]);
		expect(
			rows.filter((row) => row.kind === "version").map((row) => row.kind === "version" && row.current),
		).toEqual([true, false, false]);
	});
});

describe("flattenForms recency", () => {
	it("marks the version answered last as current when an old one came back (A, B, A)", () => {
		const returned = form(3, "Возврат", "test", [
			version("A", "2026-09-01T10:00:00Z", "2026-10-20T10:00:00Z"),
			version("B", "2026-09-10T10:00:00Z", "2026-09-15T10:00:00Z"),
		]);
		const rows = flattenForms([returned], new Set([3])).filter((row) => row.kind === "version");
		expect(rows.map((row) => row.kind === "version" && [row.version.hash, row.current])).toEqual([
			["A", true],
			["B", false],
		]);
	});
});

describe("flattenForms version period", () => {
	const periodEnds = (rows: ReturnType<typeof flattenForms>) =>
		rows.flatMap((row) => (row.kind === "version" ? [row.periodEnd] : []));

	const localDay = (iso: string) => {
		const date = new Date(iso);
		return [date.getFullYear(), date.getMonth(), date.getDate()];
	};

	it("ends a version the day before the next newer version starts, the newest is open", () => {
		const ends = periodEnds(flattenForms([safety], new Set([1])));
		expect(ends[0]).toBeNull();
		expect(localDay(ends[1])).toEqual(localDay(new Date(2026, 8, 30, 12).toISOString()));
		expect(localDay(ends[2])).toEqual(localDay(new Date(2026, 8, 14, 12).toISOString()));
	});

	it("never ends a version before it starts when two versions begin on the same day", () => {
		const sameDay = form(4, "Same day", "test", [
			version("a", new Date(2026, 9, 5, 9).toISOString()),
			version("b", new Date(2026, 9, 5, 15).toISOString()),
		]);
		const rows = flattenForms([sameDay], new Set([4]));
		const older = rows.find((row) => row.kind === "version" && row.version.hash === "a");
		expect(older?.kind === "version" && older.periodEnd).toBe(new Date(2026, 9, 5, 9).toISOString());
	});

	it("leaves the only version of a form open", () => {
		expect(periodEnds(flattenForms([feedback], new Set([2])))).toEqual([null]);
	});
});

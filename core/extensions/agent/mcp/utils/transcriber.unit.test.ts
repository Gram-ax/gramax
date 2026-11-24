import { Transcriber } from "./transcriber";

describe("Transcriber.format", () => {
	it("returns the plain text when the server sent no segments", () => {
		expect(Transcriber.format("привет")).toBe("привет");
		expect(Transcriber.format("привет", [])).toBe("привет");
	});

	it("numbers speakers in order of appearance and merges consecutive segments of one speaker", () => {
		const markdown = Transcriber.format("ignored", [
			{ speaker: "speaker_1", start: 3.4, end: 5, text: " Добрый день. " },
			{ speaker: "speaker_1", start: 5, end: 8, text: "Начнём с бюджета." },
			{ speaker: "speaker_0", start: 11.9, end: 14, text: "У меня вопрос." },
			{ speaker: "speaker_1", start: 15, end: 17, text: "Слушаю." },
		]);

		expect(markdown).toBe(
			[
				"**Спикер 1** [00:00:03]\nДобрый день. Начнём с бюджета.",
				"**Спикер 2** [00:00:11]\nУ меня вопрос.",
				"**Спикер 1** [00:00:15]\nСлушаю.",
			].join("\n\n"),
		);
	});

	it("formats a timecode past one hour", () => {
		expect(Transcriber.format("", [{ speaker: "A", start: 3725.6, end: 3730, text: "итог" }])).toBe(
			"**Спикер 1** [01:02:05]\nитог",
		);
	});

	it("skips empty segments without breaking a speaker's turn", () => {
		const markdown = Transcriber.format("", [
			{ speaker: "A", start: 0, end: 1, text: "раз" },
			{ speaker: "B", start: 1, end: 2, text: "  " },
			{ speaker: "A", start: 2, end: 3, text: "два" },
		]);

		expect(markdown).toBe("**Спикер 1** [00:00:00]\nраз два");
	});

	it("falls back to the plain text when a segment has no speaker", () => {
		const markdown = Transcriber.format("раз два", [
			{ speaker: "A", start: 0, end: 1, text: "раз" },
			{ start: 1, end: 2, text: "два" },
		]);

		expect(markdown).toBe("раз два");
	});

	it("falls back to the plain text when every segment is empty", () => {
		expect(Transcriber.format("привет", [{ speaker: "A", start: 0, end: 1, text: "" }])).toBe("привет");
	});
});

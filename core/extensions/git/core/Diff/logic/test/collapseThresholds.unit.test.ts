import {
	changedRatio,
	DIFF_COLLAPSE,
	sentencesOf,
	shouldCollapseParagraph,
	shouldCollapseSentence,
	wordsOf,
} from "@ext/git/core/Diff/logic/collapseThresholds";

describe("collapse thresholds", () => {
	describe("changedRatio", () => {
		it("is zero for identical texts", () => {
			expect(
				changedRatio(wordsOf("Согласование занимает два дня"), wordsOf("Согласование занимает два дня")),
			).toBe(0);
		});

		it("is one when nothing matches", () => {
			expect(changedRatio(wordsOf("альфа бета"), wordsOf("гамма дельта"))).toBe(1);
		});

		it("ignores word order — a reshuffle is not a rewrite", () => {
			expect(
				changedRatio(wordsOf("два дня занимает согласование"), wordsOf("согласование занимает два дня")),
			).toBe(0);
		});

		it("grows with the share of replaced words", () => {
			expect(changedRatio(wordsOf("а б в г"), wordsOf("а б в д"))).toBeCloseTo(0.25);
		});
	});

	describe("sentence", () => {
		it("keeps a small edit inline", () => {
			expect(
				shouldCollapseSentence(
					"Срок согласования составляет два рабочих дня",
					"Срок согласования составляет три рабочих дня",
				),
			).toBe(false);
		});

		it("collapses a rewritten sentence", () => {
			expect(
				shouldCollapseSentence(
					"Отдельного экрана настройки депо не предусмотрено",
					"Депо настраивается на карте маршрутов",
				),
			).toBe(true);
		});

		it("does not collapse exactly at the threshold", () => {
			const before = wordsOf("а б в г");
			const after = wordsOf("а б д е");
			expect(changedRatio(before, after)).toBe(DIFF_COLLAPSE.ratio);
			expect(shouldCollapseSentence("а б в г", "а б д е")).toBe(false);
		});
	});

	describe("paragraph", () => {
		it("splits text into sentences", () => {
			expect(sentencesOf("Первое. Второе! Третье?")).toEqual(["Первое.", "Второе!", "Третье?"]);
		});

		it("collapses when two of three sentences are rewritten", () => {
			const before = "Заявка проходит два круга. Отдельного экрана нет. Срок два дня.";
			const after = "Заявка проходит два круга. Депо настраивается на карте. Ограничение снято полностью.";

			expect(shouldCollapseParagraph(before, after)).toBe(true);
		});

		it("keeps a paragraph inline when only two of four are rewritten", () => {
			const before =
				"Первое предложение тут. Второе предложение тут. Третье предложение тут. Четвертое предложение тут.";
			const after =
				"Первое предложение тут. Совсем другое содержание здесь. Третье предложение тут. Иные слова полностью здесь.";

			expect(shouldCollapseParagraph(before, after)).toBe(false);
		});

		it("ignores an empty paragraph", () => {
			expect(shouldCollapseParagraph("", "")).toBe(false);
		});
	});
});

describe("regressions found by review", () => {
	it("does not split on abbreviations and numbers", () => {
		expect(sentencesOf("см. рис. 1 в разделе 5.4.")).toEqual(["см. рис. 1 в разделе 5.4."]);
	});

	it("does not collapse a paragraph when one sentence was inserted at the front", () => {
		const before = "Первое предложение про депо. Второе про лимиты времени. Третье про экспорт данных.";
		const after = `Новое вводное предложение здесь. ${before}`;

		expect(shouldCollapseParagraph(before, after)).toBe(false);
	});

	it("still collapses when most sentences are genuinely rewritten", () => {
		const before = "Первое предложение про депо. Второе про лимиты времени. Третье про экспорт данных.";
		const after = "Первое предложение про депо. Совсем другие слова тут. Иное содержание целиком здесь.";

		expect(shouldCollapseParagraph(before, after)).toBe(true);
	});
});

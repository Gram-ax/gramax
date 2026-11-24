// biome-ignore-all lint/style/useNamingConvention: Markdoc tag protocol field
import { createEventEmitter } from "@core/Event/EventEmitter";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import type SitePresenterEvents from "@core/SitePresenter/SitePresenterEvents";
import SitePresenterQuizEvents from "./SitePresenterQuizEvents";

const quizTree = () => ({
	$$mdtype: "Tag",
	name: "article",
	attributes: {},
	children: [
		{
			type: "question",
			attrs: { id: "q", shuffle: true },
			content: ["a", "b", "c", "d"].map((answerId) => ({ type: "questionAnswer", attrs: { answerId } })),
		},
	],
});

const mount = () => {
	const events = createEventEmitter<SitePresenterEvents>();
	new SitePresenterQuizEvents({ events } as unknown as SitePresenter).mount();
	return events;
};

const article = { props: { quiz: { shuffleQuestions: true } } };

describe("SitePresenterQuizEvents", () => {
	afterEach(() => jest.restoreAllMocks());

	it("shuffles the quiz for the reader", async () => {
		jest.spyOn(Math, "random").mockReturnValue(0);
		const events = mount();
		const mutable = { content: quizTree() as unknown };

		await events.emit("before-return-content", { mutable, article, mode: "read" } as never);

		expect(mutable.content).not.toEqual(quizTree());
	});

	it.each(["edit", "markdown"])("leaves the %s tree alone, so saving cannot reorder the file", async (mode) => {
		const events = mount();
		const original = quizTree();
		const mutable = { content: original as unknown };

		await events.emit("before-return-content", { mutable, article, mode } as never);

		expect(mutable.content).toBe(original);
	});
});

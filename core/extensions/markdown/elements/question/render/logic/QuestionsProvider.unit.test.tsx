import DateUtils from "@core-ui/utils/dateUtils";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { DateAnswerInput } from "@ext/markdown/elements/answer/render/components/DateAnswerInput";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { QuestionsProvider } from "./QuestionsProvider";

const mockRequested: string[] = [];

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async (url: { toString(): string }) => {
		mockRequested.push(url.toString());
		return { ok: false, status: 403, json: async () => ({ message: "You don't have permission to do this" }) };
	},
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => ({ enterprise: { gesUrl: "https://ges.example", modules: { quiz: true } } }) },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { user: { info: { mail: "reader@test.com" } } } },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "secret" } }),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	const apiUrlCreator = {
		isAnsweredTest: () => Url.fromBasePath("/api/enterprise/quiz/getTestResult", "", { catalogName: "secret" }),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const question = (): StoredQuestion => ({
	id: "q1",
	title: "",
	type: "one",
	order: 0,
	answers: {},
	selectedAnswers: {},
});

const article = (path: string, questions: Record<string, StoredQuestion>) => (
	<QuestionsProvider path={path} questions={questions}>
		<p>article</p>
	</QuestionsProvider>
);

const openArticle = async (questions: Record<string, StoredQuestion>) => {
	await act(async () => {
		render(article("secret/hidden.md", questions));
	});
};

describe("Quiz answers on a DocPortal article", () => {
	beforeEach(() => {
		mockRequested.length = 0;
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test("are not looked up for an article without questions, such as the 403 page of a private catalog", async () => {
		await openArticle({});

		expect(mockRequested).toEqual([]);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("are looked up for an article with questions, and a refusal shows no dialog", async () => {
		await openArticle({ q1: question() });

		expect(mockRequested).toEqual([expect.stringContaining("/api/enterprise/quiz/getTestResult")]);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test.each([
		["from an article without questions to one with them", {}, { q1: question() }, [0, 1]],
		["from an article with questions to one without them", { q1: question() }, {}, [1, 1]],
	])(
		"keep working when the reader goes %s, and look answers up only for questions",
		async (_, first, next, requests) => {
			let view: ReturnType<typeof render>;
			await act(async () => {
				view = render(article("docs/first.md", first));
			});
			const afterFirst = mockRequested.length;

			await act(async () => {
				view.rerender(article("docs/second.md", next));
			});

			expect(view.getByText("article")).toBeTruthy();
			expect([afterFirst, mockRequested.length]).toEqual(requests);
		},
	);
});

const date: StoredQuestion = {
	id: "q",
	title: "",
	type: "date",
	order: 0,
	answers: { d: { id: "d", value: "" } },
	selectedAnswers: {},
};

const tree = () => (
	<QuestionsProvider path="article" questions={{ q: date }}>
		<DateAnswerInput answerId="d" questionId="q" />
	</QuestionsProvider>
);

describe("Date default on a DocPortal article", () => {
	test("the server render has no date default, so it matches whatever timezone the reader is in", () => {
		expect(renderToString(tree())).not.toContain(DateUtils.formatDate(new Date()));
	});

	test("the reader gets today after mounting", async () => {
		await act(async () => {
			render(tree());
		});

		expect(screen.getByRole("button").textContent).toContain(DateUtils.formatDate(new Date()));
	});
});

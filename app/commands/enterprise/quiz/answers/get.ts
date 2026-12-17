import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { QuizAnswerSaveStatus } from "@ext/enterprise/EnterpriseApi";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { ensureQuizTestSnapshot } from "@ext/quiz/logic/ensureQuizTestSnapshot";
import { getQuizResult } from "@ext/quiz/logic/getQuizResult";
import { restrictToGuest } from "@ext/quiz/logic/guestQuestions";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import { assertRequiredAnswered, restrictToVisible } from "@ext/quiz/logic/restrictToVisible";
import { toReaderResult } from "@ext/quiz/logic/toReaderResult";
import { toSavedReaderResult } from "@ext/quiz/logic/toSavedReaderResult";
import { assertValidAnswers } from "@ext/quiz/logic/validateAnswers";
import type { QuizReaderState, QuizSubmitResponse } from "@ext/quiz/models/types";
import assert from "assert";

const get: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; answers: CheckAnswer[]; attemptId?: number },
	QuizSubmitResponse
> = Command.create({
	path: "enterprise/quiz/answers/get",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, articlePath, answers, attemptId }) {
		const { wm, parser, parserContextFactory } = this._app;
		const workspace = wm.current();
		const config = await workspace.config();

		if (!config.enterprise?.gesUrl) throw new QuizRequestError("not-configured");
		if (!config.enterprise?.modules?.quiz) throw new QuizRequestError("not-configured");

		const catalog = await workspace.getCatalog(catalogName, ctx);
		assert(catalog, "Catalog not found");

		const article = catalog.findItemByItemPath<Article>(articlePath);
		if (!article) throw new QuizRequestError("not-configured");

		if (await article.parsedContent.isNull()) {
			await parseContent(article, catalog, ctx, parser, parserContextFactory);
		}

		const questions = await article.parsedContent.read((p) => p?.parsedContext?.questions);
		if (!questions) throw new QuizRequestError("not-configured");

		const quizSettings = article.props.quiz;
		const isGuest = ctx.user instanceof EnterpriseUser && ctx.user.isGuest;
		const submitted = isGuest ? restrictToGuest(questions, answers) : { questions, answers };
		if (attemptId === undefined) assertRequiredAnswered(submitted.questions, submitted.answers);
		const visible = restrictToVisible(submitted.questions, submitted.answers);
		if (attemptId === undefined) assertValidAnswers(visible.questions, visible.answers);
		const results = getQuizResult(visible.questions, visible.answers, quizSettings);

		const gvc = catalog.repo.gvc;
		assert(gvc, "Repository not found");

		const state =
			attemptId === undefined
				? await this._commands.enterprise.quiz.getTestResult.do({ ctx, catalogName, articlePath })
				: { supportsAttempts: true };
		const workspaceId = workspace.path();
		const testId = await ensureQuizTestSnapshot({
			article,
			catalogName: catalog.name,
			gvc,
			questions,
			settings: quizSettings,
			supportsAttempts: state.supportsAttempts,
			exists: (testId) => this._commands.enterprise.quiz.test.exist.do({ ctx, workspaceId, testId }),
			add: (test) => this._commands.enterprise.quiz.test.add.do({ ctx, workspaceId, test }),
		});
		const transition = async (): Promise<QuizSubmitResponse> => {
			const readerState: QuizReaderState = await this._commands.enterprise.quiz.getTestResult.do({
				ctx,
				catalogName,
				articlePath,
			});
			return { passed: null, questions: [], alreadyAnswered: true, readerState };
		};
		let saved: QuizAnswerSaveStatus;
		try {
			saved = await this._commands.enterprise.quiz.answer.add.do({
				ctx,
				workspaceId,
				answer: {
					test_id: testId,
					user_mail: ctx.user.info.mail,
					answers: attemptId === undefined ? visible.answers : submitted.answers,
					...(attemptId !== undefined && { attemptId }),
				},
			});
		} catch (error) {
			if (
				error instanceof QuizRequestError &&
				["attempts-exhausted", "attempt-closed", "version-changed"].includes(error.code)
			)
				return transition();
			throw error;
		}
		if (saved === "exists") return transition();
		if (typeof saved === "object")
			return toSavedReaderResult(questions, quizSettings, saved.result, saved.attemptsLeft);
		if (attemptId !== undefined) throw new QuizRequestError("malformed");
		return toReaderResult(results, quizSettings, visible.answers);
	},

	params(ctx, q, body) {
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		const answers = body.answers;
		return { ctx, catalogName, articlePath, answers, attemptId: body.attemptId };
	},
});

export default get;

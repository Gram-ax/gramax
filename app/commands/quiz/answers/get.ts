import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { QuizTestCreate } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { pickSettings } from "@ext/markdown/elements/question/logic/questionAttrs";
import { getArticleId, getTestId } from "@ext/quiz/logic/getIds";
import { getQuizResult } from "@ext/quiz/logic/getQuizResult";
import { restrictToGuest } from "@ext/quiz/logic/guestQuestions";
import { assertRequiredAnswered, restrictToVisible } from "@ext/quiz/logic/restrictToVisible";
import { toReaderResult } from "@ext/quiz/logic/toReaderResult";
import { assertValidAnswers } from "@ext/quiz/logic/validateAnswers";
import type { QuizResult } from "@ext/quiz/models/types";
import assert from "assert";

const get: Command<{ ctx: Context; catalogName: string; articlePath: Path; answers: CheckAnswer[] }, QuizResult> =
	Command.create({
		path: "quiz/answers/get",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

		async do({ ctx, catalogName, articlePath, answers }) {
			const { wm, parser, parserContextFactory } = this._app;
			const workspace = wm.current();
			const config = await workspace.config();

			if (!config.enterprise?.gesUrl) return { passed: false, questions: [] };
			if (!config.enterprise?.modules?.quiz) return { passed: false, questions: [] };

			const catalog = await workspace.getCatalog(catalogName, ctx);
			assert(catalog, "Catalog not found");

			const article = catalog.findItemByItemPath<Article>(articlePath);
			if (!article) return { passed: false, questions: [] };

			if (await article.parsedContent.isNull()) {
				await parseContent(article, catalog, ctx, parser, parserContextFactory);
			}

			const questions = await article.parsedContent.read((p) => p?.parsedContext?.questions);
			if (!questions) return { passed: false, questions: [] };

			const quizSettings = article.props.quiz;
			const isGuest = ctx.user instanceof EnterpriseUser && ctx.user.isGuest;
			const submitted = isGuest ? restrictToGuest(questions, answers) : { questions, answers };
			assertRequiredAnswered(submitted.questions, submitted.answers);
			const visible = restrictToVisible(submitted.questions, submitted.answers);
			assertValidAnswers(visible.questions, visible.answers);
			const results = getQuizResult(visible.questions, visible.answers, quizSettings);

			const gvc = catalog.repo.gvc;
			if (!gvc) return results;

			const articleId = getArticleId(article);
			const testId = await getTestId(article, catalog.name, gvc);
			const exist = await this._commands.enterprise.quiz.test.exist.do({
				ctx,
				workspaceId: workspace.path(),
				testId,
			});

			if (!exist) {
				const test: QuizTestCreate = {
					id: testId,
					articleId,
					questionsCount: questions.size,
					title: article.getTitle(),
					questions: Array.from(questions.values()).map((question) => ({
						id: question.id,
						type: question.type,
						required: question.required,
						multiple: question.multiple,
						showIf: question.showIf,
						title: question.title,
						...pickSettings(question),
						answers: Object.values(question.answers).map((answer) => ({
							id: answer.id,
							title: answer.title,
							correct: answer.correct,
							showIf: answer.showIf,
							correctPosition: answer.correctPosition,
							correctColumn: answer.correctColumn,
							type: answer.type,
							label: answer.label,
							format: answer.format,
							required: answer.required,
						})),
					})),
					settings: {
						mode: quizSettings?.mode,
						recipients: quizSettings?.recipients,
						countOfCorrectAnswers: quizSettings?.countOfCorrectAnswers,
					},
				};

				await this._commands.enterprise.quiz.test.add.do({
					ctx,
					workspaceId: workspace.path(),
					test,
				});
			}

			await this._commands.enterprise.quiz.answer.add.do({
				ctx,
				workspaceId: workspace.path(),
				answer: {
					test_id: testId,
					user_mail: ctx.user.info.mail,
					answers: visible.answers,
				},
			});

			return toReaderResult(results, article.props.quiz, visible.answers);
		},

		params(ctx, q, body) {
			const catalogName = q.catalogName;
			const articlePath = new Path(q.articlePath);
			const answers = body.answers;
			return { ctx, catalogName, articlePath, answers };
		},
	});

export default get;

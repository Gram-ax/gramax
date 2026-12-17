import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import NullRepository from "@ext/git/core/Repository/NullRepository";
import { buildQuizTestSnapshot } from "@ext/quiz/logic/buildQuizTestSnapshot";
import { hasQuizLimits } from "@ext/quiz/logic/ensureQuizTestSnapshot";
import { getTestId } from "@ext/quiz/logic/getIds";
import { getQuizResult } from "@ext/quiz/logic/getQuizResult";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import { restrictToVisible } from "@ext/quiz/logic/restrictToVisible";
import { toReaderResult } from "@ext/quiz/logic/toReaderResult";
import { toSavedReaderResult } from "@ext/quiz/logic/toSavedReaderResult";
import type { QuizReaderState } from "@ext/quiz/models/types";

const emptyState: QuizReaderState = { supportsAttempts: false, result: null, attempt: null, attemptsLeft: null };

const getTestResult: Command<{ ctx: Context; catalogName: string; articlePath: Path }, QuizReaderState> =
	Command.create({
		path: "enterprise/quiz/getTestResult",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

		async do({ ctx, catalogName, articlePath }) {
			const { wm } = this._app;
			const workspace = wm.current();
			const config = await workspace.config();

			if (!config.enterprise?.gesUrl) return { ...emptyState };
			if (!config.enterprise?.modules?.quiz) return { ...emptyState };

			const catalog = await workspace.getCatalog(catalogName, ctx);
			if (!catalog) return { ...emptyState };

			const article = catalog.findItemByItemPath<Article>(articlePath);
			if (!article) return { ...emptyState };

			const unavailable = (): QuizReaderState => {
				if (hasQuizLimits(article.props.quiz)) throw new QuizRequestError("unavailable");
				return { ...emptyState };
			};
			if (catalog.repo instanceof NullRepository || catalog.repo instanceof BrokenRepository)
				return unavailable();
			const gvc = catalog.repo.gvc;
			if (!gvc) return unavailable();
			if (!(await gvc.isInit())) return unavailable();

			const gesUrl = config.enterprise?.gesUrl;
			const sourceDatas = this._app.rp.getSourceDatas(ctx, workspace.path());
			const token = getGesUserToken(ctx, sourceDatas, gesUrl);
			if (!token) throw new QuizRequestError("unauthorized");

			const mail = ctx.user.info.mail;
			if (!mail) throw new QuizRequestError("unauthorized");

			const questions = await article.parsedContent.read((p) => p?.parsedContext?.questions);
			if (!questions) return unavailable();

			const snapshot = buildQuizTestSnapshot(article, catalog.name, questions, article.props.quiz);
			const api = new EnterpriseApi(gesUrl);
			const latest = await api.getLatestQuizAnswer(
				token,
				snapshot.articleId,
				snapshot.questions,
				mail,
				snapshot.settings,
			);
			const state: QuizReaderState = {
				supportsAttempts: latest.supportsAttempts,
				result: null,
				attempt: latest.attempt,
				attemptsLeft: latest.attemptsLeft,
			};
			if (latest.supportsAttempts) {
				if (latest.result)
					state.result = toSavedReaderResult(
						questions,
						article.props.quiz,
						latest.result,
						latest.attemptsLeft,
					);
				return state;
			}
			if (hasQuizLimits(article.props.quiz)) return state;
			const answers =
				latest.data ?? (await api.getQuizTestByUser(token, await getTestId(article, catalog.name, gvc), mail));
			if (answers === null) return state;
			const visible = restrictToVisible(questions, answers);
			state.result = toReaderResult(
				getQuizResult(visible.questions, visible.answers, article.props.quiz),
				article.props.quiz,
				answers,
			);
			return state;
		},

		params(ctx, q) {
			const catalogName = q.catalogName;
			const articlePath = new Path(q.articlePath);
			return { ctx, catalogName, articlePath };
		},
	});

export default getTestResult;

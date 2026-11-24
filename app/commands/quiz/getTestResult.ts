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
import { getTestId } from "@ext/quiz/logic/getIds";
import { getQuizResult } from "@ext/quiz/logic/getQuizResult";
import { restrictToVisible } from "@ext/quiz/logic/restrictToVisible";
import { toReaderResult } from "@ext/quiz/logic/toReaderResult";
import type { StoredQuizResult } from "@ext/quiz/models/types";

const getTestResult: Command<{ ctx: Context; catalogName: string; articlePath: Path }, StoredQuizResult> =
	Command.create({
		path: "quiz/getTestResult",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

		async do({ ctx, catalogName, articlePath }) {
			const { wm } = this._app;
			const workspace = wm.current();
			const config = await workspace.config();

			if (!config.enterprise?.gesUrl) return null;
			if (!config.enterprise?.modules?.quiz) return null;

			const catalog = await workspace.getCatalog(catalogName, ctx);
			if (!catalog) return null;

			const article = catalog.findItemByItemPath<Article>(articlePath);
			if (!article) return null;

			if (catalog.repo instanceof NullRepository || catalog.repo instanceof BrokenRepository) return null;
			const gvc = catalog.repo.gvc;
			if (!gvc) return null;
			if (!(await gvc.isInit())) return null;

			const gesUrl = config.enterprise?.gesUrl;
			const sourceDatas = this._app.rp.getSourceDatas(ctx, workspace.path());
			const token = getGesUserToken(ctx, sourceDatas, gesUrl);
			if (!gesUrl || !token) return null;

			const mail = ctx.user.info.mail;
			if (!mail) return null;

			const testId = await getTestId(article, catalog.name, gvc);

			const answers = await new EnterpriseApi(gesUrl).getQuizTestByUser(token, testId, mail);
			if (!answers?.length) return null;

			const questions = await article.parsedContent.read((p) => p?.parsedContext?.questions);
			if (!questions) return null;
			const visible = restrictToVisible(questions, answers);
			const results = getQuizResult(visible.questions, visible.answers, article.props.quiz);
			return toReaderResult(results, article.props.quiz, answers);
		},

		params(ctx, q) {
			const catalogName = q.catalogName;
			const articlePath = new Path(q.articlePath);
			return { ctx, catalogName, articlePath };
		},
	});

export default getTestResult;

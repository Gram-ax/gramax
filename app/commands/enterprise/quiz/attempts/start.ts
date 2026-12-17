import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import parseContent from "@core/FileStructue/Article/parseContent";
import { ensureQuizTestSnapshot } from "@ext/quiz/logic/ensureQuizTestSnapshot";
import { getQuizCommandContext } from "@ext/quiz/logic/getQuizCommandContext";
import type { QuizAttemptState } from "@ext/quiz/models/types";
import assert from "assert";

const start: Command<{ ctx: Context; catalogName: string; articlePath: Path }, QuizAttemptState> = Command.create({
	path: "enterprise/quiz/attempts/start",
	kind: ResponseKind.json,
	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],
	async do({ ctx, catalogName, articlePath }) {
		const { workspace, catalog, article, api, token } = await getQuizCommandContext(
			this._app,
			ctx,
			catalogName,
			articlePath,
		);
		if (await article.parsedContent.isNull())
			await parseContent(article, catalog, ctx, this._app.parser, this._app.parserContextFactory);
		const questions = await article.parsedContent.read((p) => p?.parsedContext?.questions);
		assert(questions, "Quiz questions not found");
		assert(catalog.repo.gvc, "Repository not found");
		const workspaceId = workspace.path();
		const testId = await ensureQuizTestSnapshot({
			article,
			catalogName: catalog.name,
			gvc: catalog.repo.gvc,
			questions,
			settings: article.props.quiz,
			supportsAttempts: true,
			exists: (testId) => this._commands.enterprise.quiz.test.exist.do({ ctx, workspaceId, testId }),
			add: (test) => this._commands.enterprise.quiz.test.add.do({ ctx, workspaceId, test }),
		});
		return api.startQuizAttempt(token, testId);
	},
	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath) };
	},
});
export default start;

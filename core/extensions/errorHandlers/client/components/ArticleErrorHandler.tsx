import ArticlePageError from "@components/Article/ArticlePageError";
import { detailsRecord } from "@ext/errorHandlers/client/components/ErrorDetails";
import ErrorHandler from "@ext/errorHandlers/client/components/ErrorHandler";

// `detailsRecord` reads page data through a hook, which a class component cannot call.
const ArticleRenderFailure = ({ error }: { error: Error }) => (
	<ArticlePageError error={{ kind: "unknown", reason: detailsRecord({ cause: error }) ?? error.message }} />
);

class ArticleErrorHandler extends ErrorHandler {
	override renderError() {
		return <ArticleRenderFailure error={this.state.error} />;
	}
}

export default ArticleErrorHandler;

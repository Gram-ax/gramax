import { cssMedia } from "@core-ui/utils/cssUtils";
// biome-ignore lint/style/noRestrictedImports: pre-existing @emotion/styled import; the Tailwind migration is not this change's scope
import styled from "@emotion/styled";
import { Loader } from "@ui-kit/Loader";

const StyledDiv = styled.div`
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;

	${cssMedia.narrow} {
		height: fit-content;
		min-height: 100dvh;
	}
`;

export const ARTICLE_LOADING_SELECTOR = "[data-article-loading]";

const ArticleLoadingView = () => (
	<StyledDiv data-article-loading="">
		<Loader size="xl" />
	</StyledDiv>
);

export default ArticleLoadingView;

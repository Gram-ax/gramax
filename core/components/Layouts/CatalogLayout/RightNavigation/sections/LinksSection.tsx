import Links from "@components/Layouts/layoutComponents";
import CloudStateService from "@core-ui/ContextServices/CloudState";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { getCatalogLinks, useGetArticleLinks } from "@core-ui/getRigthSidebarLinks";
import type { TitledLink } from "@ext/navigation/NavigationLinks";
import { EditorQuizNavigation } from "@ext/quiz/components/EditorQuizNavigation";
import { QuizNavigationInfo } from "@ext/quiz/components/QuizNavigationInfo";
import { useEditorQuizQuestions } from "@ext/quiz/hooks/useEditorQuizQuestions";
import { useHasQuizNavigation } from "@ext/quiz/hooks/useHasQuizNavigation";
import type { EditorQuizQuestion } from "@ext/quiz/logic/collectEditorQuestions";
import PublishStatusPanel from "@ext/static/components/PublishStatusPanel";

export interface LinksSectionData {
	articleLinks: TitledLink[];
	catalogLinks: TitledLink[];
	cloudServiceUrl?: string;
	editorQuestions: EditorQuizQuestion[];
	hasContent: boolean;
}

export const useLinksSectionData = (): LinksSectionData => {
	const articleLinks = useGetArticleLinks();
	const catalogLinks = getCatalogLinks();
	const cloudServiceUrl = PageDataContextService.value.conf.cloudServiceUrl;
	const isPublishedToCloud = !!cloudServiceUrl && !!CloudStateService.value?.catalogVersion;
	const hasQuizNavigation = useHasQuizNavigation();
	const editorQuestions = useEditorQuizQuestions();

	return {
		articleLinks,
		catalogLinks,
		cloudServiceUrl,
		editorQuestions,
		hasContent:
			!!articleLinks.length ||
			!!catalogLinks.length ||
			isPublishedToCloud ||
			hasQuizNavigation ||
			!!editorQuestions.length,
	};
};

export const LinksSectionContent = ({ data }: { data: LinksSectionData }) => {
	const { articleLinks, catalogLinks, cloudServiceUrl, editorQuestions } = data;

	return (
		<>
			<Links articleLinks={articleLinks} catalogLinks={catalogLinks} />
			{cloudServiceUrl && <PublishStatusPanel />}
			<QuizNavigationInfo />
			<EditorQuizNavigation questions={editorQuestions} />
		</>
	);
};

export const LinksSection = () => <LinksSectionContent data={useLinksSectionData()} />;

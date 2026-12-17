import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import t from "@ext/localization/locale/translate";
import { useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import { QuizNavigationTimerButton } from "@ext/quiz/components/QuizNavigationTimer";
import { useIsQuizEnabled } from "@ext/quiz/hooks/useIsQuizEnabled";
import { Search } from "@ext/serach/components/Search";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { useIsRightNavigationCollapsed } from "./catalogViewportWidthStore";
import { SearchButton } from "./SearchButton";
import { SearchToolbarGroup } from "./SearchToolbarGroup";

const QuizSearchToolbar = ({ search, isCollapsed }: { search: ReactNode; isCollapsed: boolean }) => {
	const hasAttempt = useQuizAttemptState((state) => !!state.attempt);
	return (
		<SearchToolbarGroup
			search={search}
			timer={isCollapsed && hasAttempt ? <QuizNavigationTimerButton /> : undefined}
		/>
	);
};

export const SearchToolbar = () => {
	const itemLinks = useItemLinks();
	const isCollapsed = useIsRightNavigationCollapsed();
	const isQuizEnabled = useIsQuizEnabled();
	const trigger = <SearchButton aria-label={t("search.name")} data-testid="catalog-search-trigger" />;

	const search = (
		<Tooltip>
			<Search
				isHomePage={false}
				itemLinks={itemLinks}
				trigger={<TooltipTrigger asChild>{trigger}</TooltipTrigger>}
			/>
			<TooltipContent>{t("search.name")}</TooltipContent>
		</Tooltip>
	);
	return isQuizEnabled ? (
		<QuizSearchToolbar isCollapsed={isCollapsed} search={search} />
	) : (
		<SearchToolbarGroup search={search} />
	);
};

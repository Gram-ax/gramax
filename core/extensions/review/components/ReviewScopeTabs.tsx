import t from "@ext/localization/locale/translate";
import { CountedTabs } from "@ext/review/components/CountedTabs";
import { useReviewStore } from "@ext/review/logic/store/ReviewStore";

interface ReviewScopeTabsProps {
	catalogCount: number;
	articleCount: number;
}

export const ReviewScopeTabs = ({ catalogCount, articleCount }: ReviewScopeTabsProps) => {
	const { currentScope, setCurrentScope } = useReviewStore((state) => ({
		currentScope: state.currentScope,
		setCurrentScope: state.setCurrentScope,
	}));

	return (
		<CountedTabs
			className="px-3 pb-1.5"
			onChange={setCurrentScope}
			tabs={[
				{ value: "catalog", label: t("editor.modes.tabs.catalog"), count: catalogCount },
				{ value: "article", label: t("editor.modes.tabs.article"), count: articleCount },
			]}
			value={currentScope}
		/>
	);
};

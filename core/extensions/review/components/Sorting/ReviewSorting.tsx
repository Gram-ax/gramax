import t from "@ext/localization/locale/translate";
import { ReviewMenu, ReviewMenuRadioOption, ReviewMenuSection } from "@ext/review/components/Menu/ReviewMenu";
import {
	type ReviewGrouping,
	type ReviewSortingOrder,
	resolveGrouping,
	useReviewStore,
} from "@ext/review/logic/store/ReviewStore";
import type { ReviewScope } from "@ext/review/models/ReviewList";
import { RadioGroup } from "@ui-kit/RadioGroup";

const GROUPING_OPTIONS: { value: ReviewGrouping; label: string; scope?: ReviewScope; disabledReason?: string }[] = [
	{ value: "none", label: "editor.modes.grouping.none" },
	{
		value: "article",
		label: "editor.modes.grouping.article",
		scope: "catalog",
		disabledReason: "editor.modes.grouping.article-disabled",
	},
	{ value: "date", label: "editor.modes.grouping.date" },
];

const SORT_OPTIONS: { value: ReviewSortingOrder; label: string }[] = [
	{ value: "newest", label: "editor.modes.sorting.newest" },
	{ value: "oldest", label: "editor.modes.sorting.oldest" },
];

export const ReviewSorting = () => {
	const { sorting, setSorting, grouping, setGrouping, currentScope } = useReviewStore((s) => ({
		sorting: s.sorting,
		setSorting: s.setSorting,
		grouping: resolveGrouping(s.grouping, s.currentScope),
		setGrouping: s.setGrouping,
		currentScope: s.currentScope,
	}));

	return (
		<ReviewMenu className="w-48" icon="settings-2" title={t("editor.modes.view")}>
			<ReviewMenuSection title={t("editor.modes.grouping.title")}>
				<RadioGroup
					className="gap-0"
					onValueChange={(value) => setGrouping(value as ReviewGrouping)}
					value={grouping}
				>
					{GROUPING_OPTIONS.map((option) => (
						<ReviewMenuRadioOption
							disabledReason={
								option.scope && option.scope !== currentScope
									? t(option.disabledReason as keyof typeof t)
									: undefined
							}
							key={option.value}
							label={t(option.label as keyof typeof t)}
							value={option.value}
						/>
					))}
				</RadioGroup>
			</ReviewMenuSection>
			<ReviewMenuSection title={t("editor.modes.sorting.order")}>
				<RadioGroup
					className="gap-0"
					onValueChange={(value) => setSorting(value as ReviewSortingOrder)}
					value={sorting}
				>
					{SORT_OPTIONS.map((option) => (
						<ReviewMenuRadioOption
							key={option.value}
							label={t(option.label as keyof typeof t)}
							value={option.value}
						/>
					))}
				</RadioGroup>
			</ReviewMenuSection>
		</ReviewMenu>
	);
};

import { useDebounceValue } from "@core-ui/hooks/useDebounceValue";
import useWatch from "@core-ui/hooks/useWatch";
import t from "@ext/localization/locale/translate";
import { useReviewStore } from "@ext/review/logic/store/ReviewStore";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { useState } from "react";

export const ReviewItemSearcher = () => {
	const { searchQuery, setSearchQuery } = useReviewStore((s) => ({
		searchQuery: s.searchQuery,
		setSearchQuery: s.setSearchQuery,
	}));

	const [searchInput, setSearchInput] = useState("");
	const { value: debouncedSearch } = useDebounceValue(searchInput, 300);

	useWatch(() => {
		setSearchQuery(debouncedSearch);
	}, [debouncedSearch]);

	useWatch(() => {
		if (!searchQuery) setSearchInput("");
	}, [searchQuery]);

	return (
		<div className="pb-1.5 px-3">
			<Input
				onChange={(event) => setSearchInput(event.target.value)}
				placeholder={t("editor.modes.search-placeholder")}
				startIcon={<Icon className="text-muted h-3.5 w-3.5" icon="search" />}
				value={searchInput}
				variant="panel"
			/>
		</div>
	);
};

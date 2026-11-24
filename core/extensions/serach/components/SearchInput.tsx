import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useSearch } from "@ext/serach/components/SearchContext";
import { useSearchQueryInputRef } from "@ext/serach/components/SearchKeyboard";
import { SUGGESTIONS_LIST_ID, suggestionId } from "@ext/serach/components/suggestions/SearchSuggestionsList";
import { WithTooltip } from "@ext/serach/components/WithTooltip";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";

export const SearchInput = () => {
	const state = useSearch();
	const { ai, query, clear } = state;
	const inputRef = useSearchQueryInputRef();

	const canClear = Boolean(query.value);

	return (
		<div className="px-4 py-3.5 pr-2 flex gap-2 items-center h-12">
			<div className="cursor-auto">
				<Icon icon={"search"} size="lg" />
			</div>
			<Input
				aria-activedescendant={
					state.suggestions.active >= 0 ? suggestionId(state.suggestions.active) : undefined
				}
				aria-autocomplete="list"
				aria-controls={state.suggestions.open ? SUGGESTIONS_LIST_ID : undefined}
				aria-expanded={state.suggestions.open}
				// The field is the dialog's header: no frame, and the regular weight over the global light one of `input`.
				className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 font-normal text-base shadow-none hover:shadow-none focus:border-0 focus:bg-transparent focus:shadow-none"
				data-qa={t("search.placeholder")}
				onChange={(e) => {
					query.set(e.target.value);
				}}
				placeholder={t("search.placeholder")}
				ref={inputRef}
				role="combobox"
				type="text"
				value={query.value}
			/>
			<div className="">
				{canClear && (
					<SearchClearButton
						onClick={() => {
							clear();
							inputRef.current?.focus();
						}}
					/>
				)}
			</div>
			{ai.available && <SearchAiButton className="-ml-1" enabled={state.aiEnabled} onClick={ai.toggle} />}
		</div>
	);
};

type SearchAiButtonProps = {
	enabled: boolean;
	onClick: () => void;
	className?: string;
};

const SearchAiButton = (props: SearchAiButtonProps) => {
	const { enabled, onClick, className } = props;
	return (
		<WithTooltip tooltip={t("search.ai")}>
			<Button className={cn("h-8 w-8 p-0.5", className)} onClick={onClick} variant="ghost">
				<Icon className={cn(enabled && "fill-current")} color="#6D28D9" icon="sparkles" size="md" />
			</Button>
		</WithTooltip>
	);
};

type SearchClearButtonProps = {
	onClick: () => void;
};

const SearchClearButton = (props: SearchClearButtonProps) => {
	const { onClick } = props;
	return (
		<WithTooltip tooltip={t("clear")}>
			<Button className="h-8 w-8 p-0.5" onClick={onClick} variant="link">
				<Icon icon="x" size="md" />
			</Button>
		</WithTooltip>
	);
};

import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { SettingsEmptyState } from "./SettingsEmptyState";
import { splitByQuery } from "./searchSettings";
import { useSettingsNavigate } from "./settingsNavigateContext";

export type SettingsSearchResult = {
	id: string;
	title: string;
	description?: string;
	location: string;
};

export type SettingsSearchResultsProps = {
	query: string;
	results: SettingsSearchResult[];
	empty: { title: string; description: string };
	onSelect: (id: string) => void;
};

const MarkedText = ({ text, query }: { text: string; query: string }) => {
	let offset = 0;
	return splitByQuery(text, query).map((segment) => {
		const key = offset;
		offset += segment.text.length;
		return segment.match ? (
			<mark className="bg-[var(--search-fragment-highlight-bg)] text-inherit" key={key}>
				{segment.text}
			</mark>
		) : (
			<span key={key}>{segment.text}</span>
		);
	});
};

export const SettingsSearchResults = ({ query, results, empty, onSelect }: SettingsSearchResultsProps) => {
	const navigate = useSettingsNavigate();
	if (!results.length)
		return <SettingsEmptyState description={empty.description} icon="search-x" title={empty.title} />;

	return (
		<ul className="-mx-3 flex flex-col">
			{results.map((result) => (
				<li className="border-b border-secondary-border last:border-b-0" key={result.id}>
					<button
						className="flex w-full items-center gap-4 px-3 py-3 text-left transition-colors hover:bg-secondary-bg-hover focus-visible:bg-secondary-bg-hover focus-visible:outline-hidden motion-reduce:transition-none"
						onClick={() => {
							onSelect(result.id);
							navigate();
						}}
						type="button"
					>
						<div className="flex min-w-0 flex-1 flex-col gap-1">
							<span className="text-sm font-medium text-primary-fg">
								<MarkedText query={query} text={result.title} />
							</span>
							{result.description && (
								<span className="text-xs text-muted">
									<MarkedText query={query} text={result.description} />
								</span>
							)}
						</div>
						<span className="flex max-w-40 shrink-0 items-center gap-1 text-xs text-muted">
							<TextOverflowTooltip>{result.location}</TextOverflowTooltip>
							<Icon className="shrink-0" icon="chevron-right" />
						</span>
					</button>
				</li>
			))}
		</ul>
	);
};

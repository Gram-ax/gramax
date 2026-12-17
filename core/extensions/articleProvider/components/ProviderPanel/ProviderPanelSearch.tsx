import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";

type ProviderPanelSearchProps = {
	query: string;
	onQueryChange: (query: string) => void;
	placeholder?: string;
	ariaLabel?: string;
};

export const ProviderPanelSearch = ({ query, onQueryChange, placeholder, ariaLabel }: ProviderPanelSearchProps) => (
	<Input
		aria-label={ariaLabel ?? placeholder}
		onChange={(event) => onQueryChange(event.target.value)}
		placeholder={placeholder}
		startIcon={<Icon className="h-4 w-4 text-muted" icon="search" />}
		value={query}
		variant="panel"
	/>
);

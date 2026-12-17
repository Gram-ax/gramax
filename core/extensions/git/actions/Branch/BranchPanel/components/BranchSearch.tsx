import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";

type BranchSearchProps = {
	value: string;
	onChange: (value: string) => void;
};

export const BranchSearch = ({ value, onChange }: BranchSearchProps) => (
	<Input
		data-qa="qa-branch-search"
		onChange={(event) => onChange(event.target.value)}
		placeholder={`${t("find-branch")}...`}
		startIcon={<Icon className="h-4 w-4 text-muted" icon="search" />}
		value={value}
		variant="panel"
	/>
);

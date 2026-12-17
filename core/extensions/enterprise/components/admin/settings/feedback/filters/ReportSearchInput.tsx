import { useDebounce } from "@core-ui/hooks/useDebounce";
import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import { useState } from "react";

const SEARCH_DELAY_MS = 300;

interface ReportSearchInputProps {
	placeholder: string;
	onSearch: (search: string) => void;
}

export const ReportSearchInput = ({ placeholder, onSearch }: ReportSearchInputProps) => {
	const [value, setValue] = useState("");
	const { start: search } = useDebounce(onSearch, SEARCH_DELAY_MS);

	return (
		<TableToolbarTextInput
			className="w-64 flex-none"
			data-testid="report-search"
			onChange={(event) => {
				setValue(event.target.value);
				search(event.target.value);
			}}
			placeholder={placeholder}
			value={value}
		/>
	);
};

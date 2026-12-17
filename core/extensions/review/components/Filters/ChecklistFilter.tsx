import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Checkbox, type CheckedState } from "@ui-kit/Checkbox";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { MenuItem } from "@ui-kit/MenuItem";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { Skeleton } from "@ui-kit/Skeleton";
import { type HTMLAttributes, useCallback, useMemo, useState } from "react";

export interface ChecklistOption {
	id: string;
	name: string;
}

interface ChecklistFilterProps {
	options: ChecklistOption[];
	isLoading: boolean;
	placeholder: string;
	/** `null` selects them all. */
	selected: string[] | null;
	onChange: (selected: string[] | null) => void;
}

interface FilterItemProps extends HTMLAttributes<HTMLDivElement> {
	checked: CheckedState;
}

const FilterItem = ({ checked, className, children, ...props }: FilterItemProps) => {
	return (
		<MenuItem
			className={cn("!bg-transparent hover:!bg-secondary-bg-hover focus:!bg-secondary-bg-hover", className)}
			{...props}
		>
			<Checkbox checked={checked} />
			<span className="font-normal text-sm">{children}</span>
		</MenuItem>
	);
};

export const ChecklistFilter = ({ options, isLoading, placeholder, selected, onChange }: ChecklistFilterProps) => {
	const [search, setSearch] = useState("");

	const filtered = useMemo(() => {
		const q = search.toLowerCase();
		return q.length > 0
			? options.filter((o) => o.name.toLowerCase().includes(q) || o.id.toLowerCase().includes(q))
			: options;
	}, [options, search]);

	const toggle = useCallback(
		(id: string) => {
			const current = selected ?? options.map((o) => o.id);
			const next = current.includes(id) ? current.filter((e) => e !== id) : [...current, id];
			onChange(next.length === options.length ? null : next);
		},
		[selected, options, onChange],
	);

	const allSelected = selected === null ? true : selected.length === 0 ? false : "indeterminate";

	const handleSelectAll = useCallback(() => {
		onChange(selected !== null ? null : []);
	}, [onChange, selected]);

	return (
		<div className="space-y-1.5">
			<Input
				className="h-8 text-sm"
				onChange={(event) => setSearch(event.target.value)}
				placeholder={placeholder}
				startIcon={<Icon className="text-muted" icon="search" />}
				value={search}
				variant="panel"
			/>
			<ScrollShadowContainer className="max-h-48 space-y-0.5">
				<FilterItem checked={allSelected} className="!text-muted" onClick={handleSelectAll}>
					({t("select-all").toLowerCase()})
				</FilterItem>

				{isLoading ? (
					<>
						<Skeleton className="h-8 w-full rounded-md" />
						<Skeleton className="h-8 w-full rounded-md" />
					</>
				) : (
					filtered.map((option) => (
						<FilterItem
							checked={selected === null || selected.includes(option.id)}
							className="text-primary-fg"
							key={option.id}
							onClick={() => toggle(option.id)}
						>
							{option.name}
						</FilterItem>
					))
				)}
			</ScrollShadowContainer>
		</div>
	);
};

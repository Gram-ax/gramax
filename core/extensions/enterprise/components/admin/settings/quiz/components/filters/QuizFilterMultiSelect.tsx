import { useDebounce } from "@core-ui/hooks/useDebounce";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import type { LoadOptionsResult } from "@ui-kit/AsyncSearchSelect";
import { Checkbox } from "@ui-kit/Checkbox";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@ui-kit/Command";
import { Loader } from "@ui-kit/Loader";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactNode, useCallback, useState } from "react";

interface FilterMultiSelectProps {
	existingOptions: string[];
	trigger: ReactNode;
	searchPlaceholder?: string;
	loadingPlaceholder?: string;
	emptyPlaceholder?: string;
	disabled: boolean;
	icon?: string;
	loadOptions: (params: { searchQuery: string }) => Promise<LoadOptionsResult<SearchSelectOption>>;
	onAdd: (tests: string[]) => void;
	onRemove: (tests: string[]) => void;
	/** Draws an option other than as one line of text: a person as `PersonLabel`. */
	renderOption?: (option: SearchSelectOption) => ReactNode;
}

export const FilterMultiSelect = (props: FilterMultiSelectProps) => {
	const {
		onAdd,
		onRemove,
		existingOptions = [],
		loadOptions,
		trigger,
		searchPlaceholder = t("find2"),
		loadingPlaceholder = t("loading2"),
		emptyPlaceholder = t("empty"),
		disabled,
		icon = "book-check",
		renderOption,
	} = props;
	const [isLoading, setIsLoading] = useState(false);
	const [options, setOptions] = useState<SearchSelectOption[]>([]);

	const { start: debouncedLoadOptions, cancel: cancelDebouncedLoadOptions } = useDebounce(
		(value: string) => {
			return loadOptions({ searchQuery: value }).then(({ options: newOptions }) => {
				setOptions(newOptions);
				setIsLoading(false);
			});
		},
		250,
		true,
	);

	const handleTestsChange = useCallback(
		(option: SearchSelectOption) => {
			const value = String(option.value);
			if (existingOptions.includes(value)) onRemove(existingOptions.filter((existing) => existing !== value));
			else onAdd([...existingOptions, value]);
		},
		[existingOptions, onAdd, onRemove],
	);

	const onSearchChange = useCallback(
		(value: string) => {
			setIsLoading(true);
			cancelDebouncedLoadOptions();
			debouncedLoadOptions(value);
		},
		[cancelDebouncedLoadOptions, debouncedLoadOptions],
	);

	const handleOpenChange = useCallback(
		async (open: boolean) => {
			if (!open) return;
			setIsLoading(true);

			const data = await loadOptions({ searchQuery: "" });
			setOptions(data.options);
			setIsLoading(false);
		},
		[loadOptions],
	);

	return (
		<>
			<Popover onOpenChange={handleOpenChange}>
				<PopoverTrigger asChild>
					<Button disabled={disabled} endIcon="chevron-down" startIcon={icon} variant="outline">
						{trigger} {existingOptions.length > 0 ? `(${existingOptions.length})` : ""}
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className="w-80 p-0"
					style={{ maxWidth: "var(--radix-popover-content-available-width)" }}
				>
					<Command shouldFilter={false}>
						<CommandInput
							autoFocus
							onValueChange={(e) => {
								onSearchChange(e);
							}}
							placeholder={searchPlaceholder}
						/>
						<CommandList>
							{isLoading ? (
								<CommandEmpty>
									<Loader />
									{loadingPlaceholder}
								</CommandEmpty>
							) : (
								<CommandEmpty>{emptyPlaceholder}</CommandEmpty>
							)}
							{!isLoading &&
								options.map((option) => (
									<CommandItem key={option.value} onSelect={() => handleTestsChange(option)}>
										<Checkbox checked={existingOptions.includes(String(option.value))} />
										{renderOption ? (
											renderOption(option)
										) : (
											<TextOverflowTooltip className="max-w-full w-full">
												{option.label}
											</TextOverflowTooltip>
										)}
									</CommandItem>
								))}
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
		</>
	);
};

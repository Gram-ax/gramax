import { Icon } from "@ui-kit/Icon";
import { MultiSelect, type MultiSelectProps, type SearchSelectOption } from "@ui-kit/MultiSelect";
import { useCallback } from "react";
import NotificationSelectionTag from "./NotificationSelectionTag";

interface NotificationMultiSelectProps<T extends SearchSelectOption>
	extends Pick<MultiSelectProps<T>, "disabled" | "errorText" | "invalid" | "renderOption"> {
	label: string;
	value: T[];
	onChange: (value: T[]) => void;
	loadOptions: MultiSelectProps<T>["loadOptions"];
	placeholder: string;
	searchPlaceholder?: string;
	emptyText?: string;
	getWarning?: (option: T) => string | undefined;
}

// The UI kit looks up a clicked row by label. Keep its key separate from the name we render.
const toRow = <T extends SearchSelectOption>(option: T) => ({
	value: option.value,
	label: JSON.stringify(option.value),
	disabled: option.disabled,
	item: option,
});

const NotificationMultiSelect = <T extends SearchSelectOption>({
	label,
	value,
	onChange,
	getWarning,
	disabled,
	renderOption,
	loadOptions,
	...props
}: NotificationMultiSelectProps<T>) => {
	const loadRows = useCallback(
		async (params: Parameters<typeof loadOptions>[0]) => {
			const result = await loadOptions(params);
			return { ...result, options: result.options.map(toRow) };
		},
		[loadOptions],
	);
	return (
		<div
			className="relative min-h-10 w-full lg:min-h-9"
			onKeyDownCapture={(event) => {
				// Tags have their own focusable controls; prevent invisible tag selection in the underlying trigger.
				const target = event.target as HTMLElement;
				if (
					target.getAttribute("role") === "combobox" &&
					target.getAttribute("aria-expanded") !== "true" &&
					["ArrowLeft", "ArrowRight", "Home", "End", "Delete", "Backspace"].includes(event.key)
				) {
					event.preventDefault();
					event.stopPropagation();
				}
			}}
		>
			<MultiSelect
				{...props}
				className="absolute inset-0 [&>button]:h-full"
				disabled={disabled}
				loadOptions={loadRows}
				onChange={(rows) => onChange(rows.map((row) => row.item))}
				renderOption={(data) =>
					data.type === "trigger" ? (
						<span className="sr-only" key={String(data.option.value)}>
							{label}, {data.option.item.label}
						</span>
					) : (
						(renderOption?.({ ...data, option: data.option.item }) ?? (
							<>
								{data.option.item.label}
								{data.isSelected && <Icon className="ml-auto" icon="check" />}
							</>
						))
					)
				}
				value={value.map(toRow)}
			/>
			{value.length > 0 && (
				<div className="pointer-events-none relative z-[1] flex flex-wrap gap-1.5 py-[0.3125rem] pl-1.5 pr-10 lg:gap-1">
					{value.map((option) => (
						<NotificationSelectionTag
							disabled={disabled}
							key={String(option.value)}
							label={option.label}
							onClose={() => onChange(value.filter(({ value }) => value !== option.value))}
							warning={getWarning?.(option)}
						/>
					))}
				</div>
			)}
		</div>
	);
};

export default NotificationMultiSelect;

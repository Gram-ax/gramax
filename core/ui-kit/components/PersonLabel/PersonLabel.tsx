import { Icon } from "@ui-kit/Icon";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { RenderOptionProps } from "ics-ui-kit/components/search-select/async-search-select/types";

export interface PersonLabelProps {
	name?: string;
	mail: string;
}

export const PersonLabel = ({ name, mail }: PersonLabelProps) => {
	const trimmedName = name?.trim() ?? "";
	const trimmedMail = mail.trim();
	const distinctName = trimmedName && trimmedName.toLowerCase() !== trimmedMail.toLowerCase() ? trimmedName : "";

	return (
		<span className="flex min-w-0 flex-1 items-center gap-3">
			<TextOverflowTooltip className={distinctName && trimmedMail ? "min-w-0 shrink" : "min-w-0 flex-1"}>
				{distinctName || trimmedMail}
			</TextOverflowTooltip>
			{distinctName && trimmedMail && (
				<TextOverflowTooltip className="min-w-0 grow basis-1/3 text-right text-xs text-muted">
					{trimmedMail}
				</TextOverflowTooltip>
			)}
		</span>
	);
};

export const renderPersonOption =
	<T extends SearchSelectOption>(personOf: (option: T) => PersonLabelProps) =>
	(data: RenderOptionProps<T>) =>
		data.type === "list" ? (
			<>
				<PersonLabel {...personOf(data.option)} />
				{data.isSelected && <Icon className="shrink-0" icon="check" />}
			</>
		) : undefined;

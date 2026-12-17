import { cn } from "@core-ui/utils/cn";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@ui-kit/Select";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export type QuestionOption = { value: string; label: string };

interface QuestionSelectProps {
	label?: string;
	block?: boolean;
	value: string;
	options: QuestionOption[];
	onChange: (value: string) => void;
}

export const QuestionSelect = ({ label, block, value, options, onChange }: QuestionSelectProps) => (
	<div className={cn("flex min-w-0 items-center gap-2", block && "w-full")}>
		<Select onValueChange={onChange} value={value}>
			<SelectTrigger className={cn("min-w-0 max-w-full gap-2", block ? "w-full" : "w-auto")}>
				{label && <span className="shrink-0 text-muted">{label}</span>}
				<TextOverflowTooltip>{options.find((option) => option.value === value)?.label}</TextOverflowTooltip>
			</SelectTrigger>
			<SelectContent className="font-sans font-normal">
				{options.map((option) => (
					<SelectItem key={option.value} value={option.value}>
						{option.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	</div>
);

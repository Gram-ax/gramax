import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Label } from "@ui-kit/Label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { Switch } from "@ui-kit/Switch";
import { useId } from "react";
import { getMultipleLabel, MENU_TYPES, type MenuType } from "../../logic/questionTypeMenu";
import type { getQuestionTypeControls } from "../getQuestionTypeControls";
import { QuestionTypeLabel } from "../QuestionTypeLabel";

type QuestionTypeControls = ReturnType<typeof getQuestionTypeControls>;

const SwitchRow = ({
	label,
	checked,
	onChange,
}: {
	label: string;
	checked: boolean;
	onChange: (next: boolean) => void;
}) => {
	const id = useId();
	return (
		<div className="flex min-h-8 items-center justify-between gap-3">
			<Label className="text-sm text-primary-fg" htmlFor={id}>
				{label}
			</Label>
			<Switch checked={checked} className="shrink-0" id={id} onCheckedChange={onChange} size="sm" />
		</div>
	);
};

export const QuestionTypeField = ({ controls }: { controls: QuestionTypeControls }) => {
	const id = useId();
	const label = t("editor.question.types.name");
	const selected = MENU_TYPES.find((item) => item.value === controls.menuType);

	return (
		<section aria-label={label} className="flex flex-col gap-1">
			<div className="flex min-h-8 items-center justify-between gap-3">
				<Label className="text-sm text-primary-fg" htmlFor={id}>
					{label}
				</Label>
				<div className="w-48 shrink-0">
					<Select onValueChange={(value) => controls.selectType(value as MenuType)} value={controls.menuType}>
						<SelectTrigger className="h-8 w-full text-sm" id={id}>
							<SelectValue>
								{selected && (
									<span className="inline-flex items-center gap-2 align-middle">
										<Icon icon={selected.icon} />
										{selected.label()}
									</span>
								)}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{MENU_TYPES.map((item) => (
								<SelectItem key={item.value} value={item.value}>
									<span className="flex items-center gap-2">
										<QuestionTypeLabel item={item} />
									</span>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
			{controls.canToggleMultiple && (
				<SwitchRow
					checked={controls.multiple}
					label={getMultipleLabel(controls.type)}
					onChange={controls.setMultiple}
				/>
			)}
			{controls.canToggleRange && (
				<SwitchRow checked={controls.range} label={t("editor.question.range")} onChange={controls.setRange} />
			)}
		</section>
	);
};

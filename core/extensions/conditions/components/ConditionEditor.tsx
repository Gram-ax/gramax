import type { ConditionAction, ConditionSource, ConditionValue } from "@ext/conditions/logic/types";
import { useConditionDraft } from "@ext/conditions/logic/useConditionDraft";
import t from "@ext/localization/locale/translate";
import { Alert, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { Checkbox } from "@ui-kit/Checkbox";
import { Divider } from "@ui-kit/Divider";
import { Label } from "@ui-kit/Label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactNode, useId } from "react";

export interface ConditionEditorProps {
	sources: ConditionSource[];
	value: ConditionValue;
	target: string;
	action: ConditionAction;
	onSave: (value: string[]) => void;
	onRemove: () => void;
	onCancel: () => void;
}

const sourceLabel = (source: ConditionSource) =>
	source.ordinal === undefined ? source.title : `${source.ordinal}. ${source.title}`;

const ConditionSection = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
	<section aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5 px-2">
		<span className="text-muted text-xs font-medium" id={id}>
			{title}
		</span>
		{children}
	</section>
);

interface ConditionOptionRowProps {
	id: string;
	title: string;
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
}

const ConditionOptionRow = ({ id, title, checked, onCheckedChange }: ConditionOptionRowProps) => (
	<Label
		className="hover:bg-secondary-border flex min-h-8 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm font-normal"
		htmlFor={id}
	>
		<Checkbox checked={checked} id={id} onCheckedChange={(next) => onCheckedChange(next === true)} />
		<TextOverflowTooltip className="block min-w-0">{title}</TextOverflowTooltip>
	</Label>
);

export const ConditionEditor = ({
	sources,
	value,
	target,
	action,
	onSave,
	onRemove,
	onCancel,
}: ConditionEditorProps) => {
	const draft = useConditionDraft(sources, value);
	const id = useId();
	const empty = draft.result.length === 0;

	return (
		<div className="flex min-w-0 flex-col gap-3">
			<div className="flex min-w-0 flex-col px-2 pt-1">
				<span className="text-sm font-medium">{t("conditions.title")}</span>
				<TextOverflowTooltip className="text-muted block text-xs">{target}</TextOverflowTooltip>
			</div>

			<Divider />

			<ConditionSection id={`${id}-if`} title={t("conditions.if-title")}>
				<Select onValueChange={draft.selectSource} value={draft.source?.id ?? ""}>
					<SelectTrigger aria-label={t("conditions.source")}>
						<SelectValue placeholder={t("conditions.source")} />
					</SelectTrigger>
					<SelectContent>
						{sources.map((source) => (
							<SelectItem key={source.id} value={source.id}>
								<TextOverflowTooltip className="block">{sourceLabel(source)}</TextOverflowTooltip>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{draft.source && (
					<fieldset className="-mx-2 min-w-0">
						<legend className="text-muted px-2 pt-1.5 pb-0.5 text-xs">{t("conditions.any-of")}</legend>
						<div className="flex max-h-56 min-w-0 flex-col overflow-y-auto">
							{draft.source.options.map((option) => (
								<ConditionOptionRow
									checked={draft.selected.includes(option.id)}
									id={`${id}-${option.id}`}
									key={option.id}
									onCheckedChange={(checked) => draft.toggle(option.id, checked)}
									title={option.title}
								/>
							))}
						</div>
					</fieldset>
				)}
				{empty && draft.touched && (
					<p className="text-status-error text-xs" role="alert">
						{t("conditions.select-option")}
					</p>
				)}
			</ConditionSection>

			<ConditionSection id={`${id}-then`} title={t("conditions.then-title")}>
				<Alert className="min-w-0 rounded-lg px-3 py-2">
					<AlertIcon className="mr-2" icon={action.icon} />
					<AlertTitle asChild className="min-w-0">
						<div>
							<TextOverflowTooltip className="block">{action.label}</TextOverflowTooltip>
						</div>
					</AlertTitle>
				</Alert>
			</ConditionSection>

			<Divider />

			<div className="flex items-center gap-2 px-2 pb-1">
				{!!value?.length && (
					<Button className="text-status-error px-0" onClick={onRemove} size="sm" variant="text">
						{t("conditions.remove")}
					</Button>
				)}
				<Button className="ml-auto" onClick={onCancel} size="sm" variant="outline">
					{t("cancel")}
				</Button>
				<Button disabled={empty} onClick={() => onSave(draft.result)} size="sm" variant="primary">
					{t("save")}
				</Button>
			</div>
		</div>
	);
};

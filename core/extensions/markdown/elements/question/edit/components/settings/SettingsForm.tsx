import t from "@ext/localization/locale/translate";
import {
	isFieldVisible,
	type QuestionTypeSchema,
	type SettingErrors,
	type SettingField,
	type SettingsContext,
	type SettingsGroup,
} from "@ext/markdown/elements/question/logic/settingsSchema";
import { parseNumberInput } from "@ext/quiz/logic/numericAnswer";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { Label } from "@ui-kit/Label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { Switch } from "@ui-kit/Switch";
import { useId } from "react";
import { SettingInput } from "./SettingInput";

const GROUPS: SettingsGroup[] = ["field", "limits", "correct"];
const EMPTY_OPTION = "__empty";

interface SettingsFormProps {
	schema: QuestionTypeSchema;
	context: SettingsContext;
	isSurvey: boolean;
	errors: SettingErrors;
	onChange: (patch: Record<string, unknown>) => void;
}

const OptionLabel = ({ icon, label }: { icon?: string; label: string }) => (
	<span className="flex items-center gap-2">
		{icon && <Icon icon={icon as IconCode} />}
		{label}
	</span>
);

const toText = (value: unknown) => (value === null || value === undefined ? "" : String(value));

const FieldControl = ({
	field,
	id,
	errorId,
	props,
}: {
	field: SettingField;
	id: string;
	errorId?: string;
	props: SettingsFormProps;
}) => {
	const value = props.context.attrs[field.key];
	const change = (next: unknown) => props.onChange({ [field.key]: next });

	switch (field.kind) {
		case "number":
			return (
				<SettingInput
					describedBy={errorId}
					id={id}
					inputMode="decimal"
					invalid={!!errorId}
					onCommit={(text) => {
						if (!text.trim()) return change(null);
						const parsed = parseNumberInput(text);
						if (parsed !== null) change(parsed);
					}}
					placeholder={field.placeholder(props.context)}
					value={toText(value)}
				/>
			);
		case "text":
			return (
				<SettingInput
					describedBy={errorId}
					id={id}
					invalid={!!errorId}
					onCommit={(text) => change(text.trim() || null)}
					placeholder={field.placeholder(props.context)}
					value={toText(value)}
				/>
			);
		case "toggle":
			return (
				<Switch checked={!!value} id={id} onCheckedChange={(checked) => change(checked || null)} size="sm" />
			);
		case "select":
			return (
				<Select
					onValueChange={(next) =>
						change(field.options.find((option) => String(option.value) === next)?.value ?? null)
					}
					value={value === null || value === undefined || value === false ? EMPTY_OPTION : String(value)}
				>
					<SelectTrigger className="h-8 w-full text-sm" id={id}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{field.empty && (
							<SelectItem value={EMPTY_OPTION}>
								<OptionLabel icon={field.emptyIcon} label={t(field.empty)} />
							</SelectItem>
						)}
						{field.options.map((option) => (
							<SelectItem key={String(option.value)} value={String(option.value)}>
								<OptionLabel icon={option.icon} label={t(option.label)} />
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			);
	}
};

const SettingRow = ({ field, props }: { field: SettingField; props: SettingsFormProps }) => {
	const id = useId();
	const error = props.errors[field.key];
	const errorId = error ? `${id}-error` : undefined;

	return (
		<div className="flex flex-col gap-0.5">
			<div className="flex min-h-8 items-center justify-between gap-3">
				<Label className="text-sm text-primary-fg" htmlFor={id}>
					{t(field.label)}
				</Label>
				<div className={field.kind === "toggle" ? "shrink-0" : "w-36 shrink-0"}>
					<FieldControl errorId={errorId} field={field} id={id} props={props} />
				</div>
			</div>
			{field.hint && !error && <span className="text-xs text-muted">{t(field.hint)}</span>}
			{error && (
				<span className="text-xs text-status-error" id={errorId}>
					{error}
				</span>
			)}
		</div>
	);
};

export const SettingsForm = (props: SettingsFormProps) => {
	const visible = props.schema.fields.filter((field) => isFieldVisible(field, props.context, props.isSurvey));

	return (
		<div className="flex flex-col gap-3">
			{GROUPS.map((group) => {
				const fields = visible.filter((field) => field.group === group);
				if (!fields.length) return null;
				return (
					<section
						aria-label={t(`editor.question.settings.groups.${group}`)}
						className="flex flex-col gap-2.5"
						key={group}
					>
						<h4 className="m-0 text-xs font-medium uppercase tracking-wide text-muted">
							{t(`editor.question.settings.groups.${group}`)}
						</h4>
						{fields.map((field) => (
							<SettingRow field={field} key={field.key} props={props} />
						))}
					</section>
				);
			})}
		</div>
	);
};

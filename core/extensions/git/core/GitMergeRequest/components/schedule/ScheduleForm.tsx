import type { TimeZone } from "@core-ui/utils/dateUtils";
import { MAX_MESSAGE_LENGTH, type ScheduleFormValues } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleForm";
import { useScheduleConflict } from "@ext/git/core/GitMergeRequest/logic/schedule/useScheduleConflict";
import t from "@ext/localization/locale/translate";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { CheckboxField } from "@ui-kit/Checkbox";
import { DateTimePicker } from "@ui-kit/DateTimePicker";
import { Field } from "@ui-kit/Field";
import { AutogrowTextarea } from "@ui-kit/Textarea";
import { DisabledReason, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { ScheduleServerTime } from "./ScheduleServerTime";

export const ScheduleCheckbox = ({
	checked,
	disabledReason,
	onCheckedChange,
}: {
	checked: boolean;
	/** Why scheduling is off for this request, as the merge button explains its own. */
	disabledReason: string | null;
	onCheckedChange: (checked: boolean) => void;
}) => {
	const field = (
		<CheckboxField
			checked={checked}
			className="px-4"
			data-qa="schedule-checkbox"
			disabled={!!disabledReason}
			label={t("git.merge-requests.schedule.title")}
			onCheckedChange={(value) => onCheckedChange(value === true)}
		/>
	);
	if (!disabledReason) return field;
	// DisabledReason dims and explains its child, and CheckboxField's child is only the 16px box: the whole row explains.
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<div>{field}</div>
			</TooltipTrigger>
			<TooltipContent>{disabledReason}</TooltipContent>
		</Tooltip>
	);
};

export const ScheduleSection = ({
	value,
	onChange,
	error,
	serverTimeZone,
	now,
}: {
	value: ScheduleFormValues;
	onChange: (value: ScheduleFormValues) => void;
	error: string | null;
	serverTimeZone: TimeZone;
	now: Date;
}) => (
	<section aria-label={t("git.merge-requests.schedule.title")} className="px-2" data-qa="schedule-section">
		<div className="space-y-4 px-2">
			<Field
				control={({ id }) => (
					<div className="flex flex-col gap-2">
						<DateTimePicker
							id={id}
							min={now}
							onChange={(runAt) => onChange({ ...value, runAt })}
							value={value.runAt}
						/>
						<ScheduleServerTime at={value.runAt} serverTimeZone={serverTimeZone} />
					</div>
				)}
				error={error ?? undefined}
				layout="vertical"
				title={t("git.merge-requests.schedule.date-time")}
			/>
			<Field
				control={({ id }) => (
					<AutogrowTextarea
						id={id}
						maxLength={MAX_MESSAGE_LENGTH}
						onChange={(e) => onChange({ ...value, message: e.target.value })}
						placeholder={t("git.merge-requests.schedule.message-placeholder")}
						value={value.message}
					/>
				)}
				layout="vertical"
				title={t("git.merge-requests.schedule.message")}
			/>
		</div>
	</section>
);

/** The submit of the section, in the merge button's place. */
export const ScheduleSubmit = ({
	editing,
	disabled,
	saving,
	onSubmit,
}: {
	editing: boolean;
	disabled: boolean;
	saving: boolean;
	onSubmit: () => void;
}) => {
	const conflict = !!useScheduleConflict();
	const text = editing ? t("git.merge-requests.schedule.save") : t("git.merge-requests.schedule.submit");
	if (saving)
		return (
			<LoadingButtonTemplate
				className="w-full"
				data-qa="schedule-submit"
				size="md"
				text={text}
				variant="primary"
			/>
		);
	return (
		<DisabledReason disabled={conflict} reason={t("git.merge-requests.disable-button-reason.has-conflicts")}>
			<Button
				className="w-full"
				data-qa="schedule-submit"
				disabled={disabled}
				onClick={onSubmit}
				size="md"
				variant="primary"
			>
				{text}
			</Button>
		</DisabledReason>
	);
};

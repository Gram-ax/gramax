import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import {
	DEFAULT_EXPLAIN_UP_TO,
	RATING_VALUES,
	type RatingKind,
	type RatingSettings,
} from "@ext/enterprise/feedback/logic/articleRating";
import t from "@ext/localization/locale/translate";
import { RatingIcons } from "@ext/markdown/elements/answer/render/components/RatingAnswerInput";
import { SettingsGroup } from "@ext/settings/components/shared";
import { Switch } from "@ui-kit/Switch";

const NO = 0;

interface RatingSettingsSectionProps {
	rating: RatingSettings;
	disabled: boolean;
	onChange: (rating: RatingSettings) => void;
}

/** How readers rate articles on the portal and after which mark they are asked what is wrong. */
export const RatingSettingsSection = ({ rating, disabled, onChange }: RatingSettingsSectionProps) => (
	<SettingsGroup title={t("enterprise.admin.feedback.rating.title")}>
		<AdminSettingRow
			control={
				<Switch
					aria-label={t("enterprise.admin.feedback.rating.yes-no")}
					checked={rating.kind === "yes-no"}
					disabled={disabled}
					onCheckedChange={(yesNo) => {
						const kind: RatingKind = yesNo ? "yes-no" : "scale";
						onChange({ kind, explainUpTo: DEFAULT_EXPLAIN_UP_TO[kind] });
					}}
					size="sm"
				/>
			}
			id="feedback.rating.yes-no"
			layout="inline"
		/>
		{rating.kind === "scale" ? (
			<AdminSettingRow
				control={
					// Pressing the chosen mark again asks nobody.
					<RatingIcons
						disabled={disabled}
						label={t("enterprise.admin.feedback.rating.explain-up-to")}
						max={RATING_VALUES.scale.length}
						onChange={(mark) => onChange({ ...rating, explainUpTo: mark ?? null })}
						size="md"
						value={rating.explainUpTo ?? undefined}
					/>
				}
				id="feedback.rating.explain-up-to"
				layout="inline"
			/>
		) : (
			<AdminSettingRow
				control={
					<Switch
						aria-label={t("enterprise.admin.feedback.rating.explain-at-no")}
						checked={rating.explainUpTo === NO}
						disabled={disabled}
						onCheckedChange={(asks) => onChange({ ...rating, explainUpTo: asks ? NO : null })}
						size="sm"
					/>
				}
				id="feedback.rating.explain-at-no"
				layout="inline"
			/>
		)}
	</SettingsGroup>
);

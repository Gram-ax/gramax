import { SettingsSection } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
import { StyledField } from "@ext/enterprise/components/admin/ui-kit/StyledField";
import t from "@ext/localization/locale/translate";
import { Input } from "@ui-kit/Input";
import type { SuggestionsDraft } from "./hooks/useSuggestionsDraft";
import { SectionSwitchTitle } from "./SectionSwitchTitle";
import { SUGGESTIONS_RANGES, type SuggestionsNumber } from "./types/SearchComponent";

interface SuggestionsSectionProps {
	suggestions: SuggestionsDraft;
	isSaving: boolean;
}

const FIELDS = [
	{
		key: "limit",
		title: "enterprise.admin.search-settings.limit",
		description: "enterprise.admin.search-settings.limit-description",
	},
	{
		key: "minUsers",
		title: "enterprise.admin.search-settings.min-users",
		description: "enterprise.admin.search-settings.min-users-description",
	},
	{
		key: "days",
		title: "enterprise.admin.search-settings.days",
		description: "enterprise.admin.search-settings.days-description",
	},
] as const satisfies readonly { key: SuggestionsNumber; title: string; description: string }[];

export const SuggestionsSection = ({ suggestions, isSaving }: SuggestionsSectionProps) => {
	const { draft, invalid, setEnabled, setNumber } = suggestions;
	if (!draft) return null;

	return (
		<SettingsSection
			contentClassName="space-y-4"
			description={t("enterprise.admin.search-settings.suggestions-description")}
			title={
				<SectionSwitchTitle
					checked={draft.enabled}
					disabled={isSaving}
					onCheckedChange={setEnabled}
					title={t("enterprise.admin.search-settings.suggestions")}
				/>
			}
		>
			{draft.enabled &&
				FIELDS.map(({ key, title, description }) => {
					const { min, max } = SUGGESTIONS_RANGES[key];
					return (
						<StyledField
							control={({ id }) => (
								<Input
									className="w-24"
									disabled={isSaving}
									id={id}
									max={max}
									min={min}
									onChange={(e) => setNumber(key, e.target.value)}
									type="number"
									value={draft[key]}
								/>
							)}
							description={t(description)}
							error={
								invalid.has(key)
									? t("enterprise.admin.search-settings.out-of-range")
											.replace("{min}", String(min))
											.replace("{max}", String(max))
									: undefined
							}
							key={key}
							labelClassName="justify-center"
							title={t(title)}
						/>
					);
				})}
		</SettingsSection>
	);
};

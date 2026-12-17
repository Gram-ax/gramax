import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import t from "@ext/localization/locale/translate";
import { SettingsGroup } from "@ext/settings/components/shared";
import { Input } from "@ui-kit/Input";
import { Switch } from "@ui-kit/Switch";
import type { SuggestionsDraft } from "./hooks/useSuggestionsDraft";
import { SUGGESTIONS_RANGES, type SuggestionsNumber } from "./types/SearchComponent";

interface SuggestionsSectionProps {
	suggestions: SuggestionsDraft;
	isSaving: boolean;
}

const FIELDS = [
	{ key: "limit", id: "search.suggestions.limit" },
	{ key: "minUsers", id: "search.suggestions.minUsers" },
	{ key: "days", id: "search.suggestions.days" },
] as const satisfies readonly { key: SuggestionsNumber; id: string }[];

export const SuggestionsSection = ({ suggestions, isSaving }: SuggestionsSectionProps) => {
	const { draft, invalid, setEnabled, setNumber } = suggestions;
	if (!draft) return null;

	return (
		<SettingsGroup>
			<AdminSettingRow
				control={<Switch checked={draft.enabled} disabled={isSaving} onCheckedChange={setEnabled} size="sm" />}
				id="search.suggestions"
				layout="inline"
			/>
			{draft.enabled &&
				FIELDS.map(({ key, id }) => {
					const { min, max } = SUGGESTIONS_RANGES[key];
					return (
						<AdminSettingRow
							control={
								<Input
									disabled={isSaving}
									id={id}
									max={max}
									min={min}
									onChange={(e) => setNumber(key, e.target.value)}
									type="number"
									value={draft[key]}
								/>
							}
							controlWidth="field"
							id={id}
							key={key}
							layout="inline"
							message={
								invalid.has(key) && (
									<p className="text-xs text-status-error-fg">
										{t("enterprise.admin.search-settings.out-of-range")
											.replace("{min}", String(min))
											.replace("{max}", String(max))}
									</p>
								)
							}
						/>
					);
				})}
		</SettingsGroup>
	);
};

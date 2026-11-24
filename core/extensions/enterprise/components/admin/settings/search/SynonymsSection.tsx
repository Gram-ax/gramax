import { AddButton } from "@ext/enterprise/components/admin/ui-kit/AddButton";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { SettingsSection } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import t from "@ext/localization/locale/translate";
import { Description } from "@ui-kit/Description";
import { PageState, PageStateButtonGroup, PageStateDescription, PageStateTitle } from "@ui-kit/PageState";
import { TagInput } from "@ui-kit/TagInput";
import type { SynonymsDraft } from "./hooks/useSynonymsDraft";
import { SectionSwitchTitle } from "./SectionSwitchTitle";
import { MAX_SYNONYM_LENGTH, normalizeSynonym } from "./utils/normalizeSynonym";

interface SynonymsSectionProps {
	synonyms: SynonymsDraft;
	isSaving: boolean;
}

export const SynonymsSection = ({ synonyms, isSaving }: SynonymsSectionProps) => {
	const { settings, setEnabled, drafts, hasGroups, query, setQuery, repeated, addGroup, removeGroup, changeWords } =
		synonyms;

	return (
		<SettingsSection
			contentClassName="space-y-4"
			description={t("enterprise.admin.synonyms.description")}
			title={
				<SectionSwitchTitle
					checked={settings.enabled}
					disabled={isSaving}
					onCheckedChange={setEnabled}
					title={t("enterprise.admin.search-settings.synonyms")}
				/>
			}
		>
			{settings.enabled && !hasGroups && (
				<PageState>
					<PageStateTitle>{t("enterprise.admin.synonyms.empty")}</PageStateTitle>
					<PageStateDescription>{t("enterprise.admin.synonyms.empty-description")}</PageStateDescription>
					<PageStateButtonGroup>
						<AddButton onClick={addGroup} title={t("enterprise.admin.synonyms.add-group")} />
					</PageStateButtonGroup>
				</PageState>
			)}
			{settings.enabled && hasGroups && (
				<div className="flex items-center gap-2">
					<TableToolbarTextInput
						onChange={setQuery}
						placeholder={t("enterprise.admin.synonyms.find")}
						value={query}
					/>
					<div className="ml-auto">
						<AddButton onClick={addGroup} title={t("enterprise.admin.synonyms.add-group")} />
					</div>
				</div>
			)}

			{settings.enabled && hasGroups && drafts.length === 0 && (
				<Description>{t("enterprise.admin.synonyms.nothing-found")}</Description>
			)}

			{settings.enabled && (
				<div className="space-y-3">
					{drafts.map((draft) => {
						const tooLongWords = draft.words.filter((w) => w.length > MAX_SYNONYM_LENGTH);
						const repeatedWords = draft.words.filter((w) => repeated.has(normalizeSynonym(w)));
						return (
							<div className="flex items-start gap-2" data-qa="synonym-group" key={draft.id}>
								<div className="flex-1">
									<TagInput
										invalid={tooLongWords.length > 0 || repeatedWords.length > 0}
										onChange={(words) => changeWords(draft.id, words)}
										placeholder={t("enterprise.admin.synonyms.word-placeholder")}
										readonly={isSaving}
										value={draft.words}
									/>
									{tooLongWords.length > 0 && (
										<div className="mt-1 text-xs text-status-error">
											{t("enterprise.admin.synonyms.errors.too-long")
												.replace("{max}", String(MAX_SYNONYM_LENGTH))
												.replace("{words}", tooLongWords.join(", "))}
										</div>
									)}
									{repeatedWords.length > 0 && (
										<div className="mt-1 text-xs text-status-error">
											{t("enterprise.admin.synonyms.errors.repeated").replace(
												"{words}",
												repeatedWords.join(", "),
											)}
										</div>
									)}
								</div>
								<Button
									aria-label={t("enterprise.admin.synonyms.delete-group")}
									disabled={isSaving}
									onClick={() => removeGroup(draft.id)}
									startIcon="trash"
									variant="outline"
								>
									{t("delete")}
								</Button>
							</div>
						);
					})}
				</div>
			)}
		</SettingsSection>
	);
};

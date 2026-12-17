import TagInputWithKeyboard from "@components/Atoms/TagInputWithKeyboard";
import { DEFAULT_LFS_PATTERNS } from "@core/GitLfs/options";
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import t from "@ext/localization/locale/translate";
import { Loader } from "@ui-kit/Loader";
import { Switch } from "@ui-kit/Switch";
import { AnimatePresence, motion } from "motion/react";
import type { UseFormReturn } from "react-hook-form";
import { DocsLink, ListAction, ListWithActions, useLfsSettingsState } from "../../logic/useLfsSettingsState";
import { CatalogSettingField, CatalogSettingRow } from "../CatalogSettingRow";

export type LfsSettingsProps = {
	form: UseFormReturn<FormData>;
	onToggleAutoLfs: (next: boolean) => void;
	autoLfsChecking: boolean;
	lfsKnown: boolean;
};

export const LfsSettings = ({ form, onToggleAutoLfs, autoLfsChecking, lfsKnown }: LfsSettingsProps) => {
	const { readonly, lfsOptionsReadonly, workspaceDecides, auto, lazy, lockedExclude, language } =
		useLfsSettingsState(form);

	return (
		<>
			<CatalogSettingRow
				control={
					<div className="flex items-center gap-2">
						{autoLfsChecking && <Loader className="px-0 text-muted-foreground" size="sm" />}
						<Switch
							aria-label={t("forms.catalog-edit-props.props.lfs.auto.name")}
							checked={auto}
							disabled={readonly || workspaceDecides || autoLfsChecking || !lfsKnown}
							onCheckedChange={onToggleAutoLfs}
							size="sm"
						/>
					</div>
				}
				id="lfs.auto"
				layout="inline"
			/>
			<CatalogSettingRow
				control={
					<Switch
						aria-label={t("forms.catalog-edit-props.props.lfs.lazy.name")}
						checked={!lazy}
						disabled={lfsOptionsReadonly || !lfsKnown}
						onCheckedChange={(next) => form.setValue("lfs.lazy", !next, { shouldDirty: true })}
						size="sm"
					/>
				}
				id="lfs.lazy"
				layout="inline"
			/>
			<AnimatePresence initial={false} mode="wait">
				<motion.div
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					initial={{ opacity: 0 }}
					key={auto ? "exclude" : "patterns"}
					transition={{ duration: 0.15, ease: "easeOut" }}
				>
					{auto ? (
						<CatalogSettingField
							descriptionSuffix={<DocsLink language={language} />}
							id="lfs.exclude"
							render={(field) => (
								<ListWithActions
									actions={
										!readonly && (
											<ListAction
												icon="trash"
												onClick={() => form.setValue("lfs.exclude", [], { shouldDirty: true })}
												tooltip={t("clear")}
											/>
										)
									}
								>
									<TagInputWithKeyboard
										lockedValues={lockedExclude}
										onChange={(values) => field.onChange(values)}
										placeholder={t("forms.catalog-edit-props.props.lfs.exclude.placeholder")}
										readonly={readonly}
										value={field.value || []}
									/>
								</ListWithActions>
							)}
						/>
					) : (
						<CatalogSettingField
							descriptionSuffix={<DocsLink language={language} />}
							id="lfs.patterns"
							render={(field) => (
								<ListWithActions
									actions={
										!readonly && (
											<>
												<ListAction
													icon="stamp"
													onClick={() => form.setValue("lfs.patterns", DEFAULT_LFS_PATTERNS)}
													tooltip={t(
														"forms.catalog-edit-props.props.lfs.patterns.default-tooltip",
													)}
												/>
												<ListAction
													icon="trash"
													onClick={() => form.setValue("lfs.patterns", [])}
													tooltip={t("clear")}
												/>
											</>
										)
									}
								>
									<TagInputWithKeyboard
										onChange={(values) => field.onChange(values)}
										placeholder={t("forms.catalog-edit-props.props.lfs.patterns.placeholder")}
										readonly={readonly}
										value={field.value || []}
									/>
								</ListWithActions>
							)}
						/>
					)}
				</motion.div>
			</AnimatePresence>
		</>
	);
};

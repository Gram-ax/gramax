import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import { DeleteSelectedButton } from "@ext/enterprise/components/admin/ui-kit/DeleteSelectedButton";
import { SettingsPageLayout } from "@ext/enterprise/components/admin/ui-kit/SettingsPageLayout";
import { SettingsSection } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState, SettingsGroup } from "@ext/settings/components/shared";
import { Button } from "@ui-kit/Button";
import { Input } from "@ui-kit/Input";
import { Switch } from "@ui-kit/Switch";
import { GuestsToolbarAddBtn } from "./components/GuestsToolbarAddBtn";
import { useGuestsViewModel } from "./hooks/useGuestsViewModel";
import type { Domain } from "./types/GuestsComponent";

const GuestsComponent = () => {
	const { domain, form, setting } = useGuestsViewModel();

	return (
		<>
			<SettingsPageLayout
				contentClassName="space-y-0"
				isInitialLoading={form.isInitialLoading}
				isRefreshing={form.isRefreshing}
				isSaveDisabled={form.isSaveDisabled}
				isSaving={form.isSaving}
				onRetry={form.retry}
				onSave={form.onSave}
				page={Page.GUESTS}
				saveError={form.saveError}
				tabError={form.tabError}
			>
				<SettingsGroup title={t("enterprise.admin.guests.general-settings")}>
					<AdminSettingRow
						control={
							<Switch checked={setting.otpEnabled} onCheckedChange={setting.onOtpChange} size="sm" />
						}
						id="guests.otp"
						layout="inline"
					/>
					{setting.otpEnabled && (
						<AdminSettingRow
							control={
								<Input
									id="sessionDurationHours"
									min="1"
									name="sessionDurationHours"
									onChange={setting.handleSessionChange}
									required
									type="number"
									value={setting.localSettings.sessionDurationHours}
								/>
							}
							controlWidth="field"
							id="guests.session-duration"
							layout="inline"
						/>
					)}
				</SettingsGroup>

				{setting.otpEnabled && (
					<SettingsGroup title={t("enterprise.admin.guests.whitelist-settings")}>
						<AdminSettingRow
							control={
								<Switch
									checked={setting.localSettings.whitelistEnabled}
									onCheckedChange={(checked) =>
										setting.setLocalSettings((prev) => ({
											...prev,
											whitelistEnabled: checked as boolean,
										}))
									}
									size="sm"
								/>
							}
							id="guests.whitelist"
							layout="inline"
						/>

						{setting.localSettings.whitelistEnabled && (
							<SettingsSection
								className="py-4"
								description={t("enterprise.admin.guests.whitelist-domains-description")}
								headerClassName="border-b border-secondary-border pb-3"
								title={t("enterprise.admin.guests.whitelist-domains")}
								titleClassName="text-sm"
							>
								<SelectableTable<Domain>
									className="mt-4"
									columns={domain.columns}
									data={domain.rows}
									getRowId={domain.getId}
									onRowSelectionChange={domain.setSelection}
									renderEmptyState={(searchQuery) => (
										<SettingsEmptyState
											className="min-h-0 py-8"
											description={
												searchQuery
													? t("settings-empty.search.description", { query: searchQuery })
													: t("settings-empty.guest-domains.description")
											}
											icon={searchQuery ? "search-x" : "globe"}
											opticalCenter={false}
											size="sm"
											title={t(
												searchQuery
													? "settings-empty.search.title"
													: "settings-empty.guest-domains.title",
											)}
										>
											{!searchQuery && (
												<GuestsToolbarAddBtn
													existingDomains={setting.localSettings.domains || []}
													onAddDomain={domain.add}
													trigger={
														<Button size="xs" startIcon="plus">
															{t("enterprise.admin.guests.domains.add-domain")}
														</Button>
													}
												/>
											)}
										</SettingsEmptyState>
									)}
									rowSelection={domain.selection}
									searchColumnId={domain.searchColumnId}
									searchPlaceholder={t("enterprise.admin.guests.domains.find")}
									toolbarActions={
										domain.rows.length > 0 && (
											<>
												<DeleteSelectedButton
													count={domain.selected.length}
													onClick={domain.removeSelected}
												/>
												<GuestsToolbarAddBtn
													existingDomains={setting.localSettings.domains || []}
													onAddDomain={domain.add}
												/>
											</>
										)
									}
								/>
							</SettingsSection>
						)}
					</SettingsGroup>
				)}
			</SettingsPageLayout>
		</>
	);
};

export default GuestsComponent;

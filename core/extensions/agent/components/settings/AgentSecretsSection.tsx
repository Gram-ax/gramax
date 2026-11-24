import { SettingsEmptyState } from "@ext/enterprise/components/admin/ui-kit/SettingsEmptyState";
import { TableToolbar } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbar";
import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import t from "@ext/localization/locale/translate";
import SectionHeader from "@ext/settings/components/SectionHeader";
import { Button } from "@ui-kit/Button";
import { useEffect, useMemo, useState } from "react";
import { AgentSecretsTable } from "./AgentSecretsTable";
import type { AgentSecrets } from "./useAgentSecrets";

const AgentSecretsSection = ({ agentSecrets }: { agentSecrets: AgentSecrets }) => {
	const {
		form,
		fields,
		secrets,
		isLoading,
		load,
		addDraftSecret,
		deleteSecret,
		focusedDraftRowId,
		focusedDraftField,
		clearFocusedDraft,
	} = agentSecrets;
	const [filterValue, setFilterValue] = useState("");

	useEffect(load, [load]);

	const visibleRows = useMemo(() => {
		const query = filterValue.trim().toLowerCase();
		return fields
			.map((field, index) => ({ id: field.id, index }))
			.filter(({ index }) => {
				if (!query) return true;
				const row = secrets[index];
				return (
					row.key.toLowerCase().includes(query) ||
					row.login.toLowerCase().includes(query) ||
					row.url.toLowerCase().includes(query)
				);
			});
	}, [fields, secrets, filterValue]);

	const isEmpty = !isLoading && fields.length === 0;

	return (
		<div className="flex flex-col flex-1 min-h-0 gap-5">
			<SectionHeader
				description={t("app-settings.keys-passwords.description")}
				title={t("app-settings.keys-passwords.title")}
			/>

			{isEmpty ? (
				<SettingsEmptyState
					action={{ label: t("app-settings.keys-passwords.add"), onClick: () => addDraftSecret() }}
					description={t("app-settings.keys-passwords.empty-state.description")}
					icon="key-round"
					title={t("app-settings.keys-passwords.empty-state.title")}
				/>
			) : (
				<div className="flex flex-col flex-1 min-h-0">
					<TableToolbar
						className="pt-0"
						input={
							<TableToolbarTextInput
								onChange={(value) => setFilterValue(value ?? "")}
								placeholder={t("app-settings.keys-passwords.search-placeholder")}
								value={filterValue}
							/>
						}
					>
						<Button onClick={() => addDraftSecret()} startIcon="plus" type="button" variant="outline">
							{t("app-settings.keys-passwords.add")}
						</Button>
					</TableToolbar>

					<AgentSecretsTable
						emptyState={
							<SettingsEmptyState
								description={t("app-settings.keys-passwords.empty-search.description").replace(
									"{{query}}",
									filterValue.trim(),
								)}
								icon="search-x"
								title={t("app-settings.keys-passwords.empty-search.title")}
							/>
						}
						focusedField={focusedDraftField}
						focusedRowId={focusedDraftRowId}
						form={form}
						isLoading={isLoading}
						onDeleteRow={deleteSecret}
						onDraftFocusHandled={clearFocusedDraft}
						rows={visibleRows}
					/>
				</div>
			)}
		</div>
	);
};

export default AgentSecretsSection;

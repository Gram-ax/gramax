import { StyledField } from "@ext/enterprise/components/admin/ui-kit/StyledField";
import { getGesErrorTitle } from "@ext/enterprise/errors/getGesErrorText";
import t from "@ext/localization/locale/translate";
import { AsyncSearchSelect } from "@ui-kit/AsyncSearchSelect";
import { InlineError } from "@ui-kit/InlineError";
import { useDefaultGroupField } from "../hooks/useDefaultGroupField";
import type { GitGroup, SavedGitGroup } from "../types/WorkspaceComponent";

interface WorkspaceDefaultGroupProps {
	value: SavedGitGroup | null;
	onChange: (group: GitGroup | null) => void;
}

export const WorkspaceDefaultGroup = ({ value, onChange }: WorkspaceDefaultGroupProps) => {
	const { selected, loadOptions, selectGroup, clearGroup, error, missing, retry } = useDefaultGroupField(
		value,
		onChange,
	);

	return (
		<StyledField
			control={() => (
				<div className="space-y-2">
					<AsyncSearchSelect
						loadMode="auto"
						loadOptions={loadOptions}
						onChange={selectGroup}
						onClear={clearGroup}
						value={selected}
					/>
					{(error || missing) && (
						<InlineError
							action={{ text: t("try-again"), onClick: retry }}
							title={
								missing
									? t("enterprise.admin.workspace.default-group.not-found")
									: getGesErrorTitle(error)
							}
						/>
					)}
				</div>
			)}
			description={t("enterprise.admin.workspace.default-group.description")}
			descriptionPlacement="icon"
			title={t("enterprise.admin.workspace.default-group.title")}
		/>
	);
};

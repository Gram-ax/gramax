import type {
	AccessRowEditing,
	SaveRow,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessRowSave";
import { roleStateOf } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/roleStateOf";
import { groupRoleChange } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessChanges";
import { changeDraftRole } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import {
	type AccessGroup,
	type GroupCandidate,
	type GroupDraft,
	groupKey,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareGroupAccess";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import { useGroupRoleRules } from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import type { Dispatch, SetStateAction } from "react";
import { AccessRoleControl } from "./AccessRoleControl";
import { AccessGroupRow } from "./AccessRow";
import { AccessSection } from "./AccessSection";
import { DraftBadge } from "./DraftBadge";

export type GroupRowEditing = {
	drafts: GroupDraft[];
	editing: AccessRowEditing;
	onDraftsChange: Dispatch<SetStateAction<GroupDraft[]>>;
	saveRow: SaveRow;
};

/** A draft group changes its role in place; a saved one is saved at once. */
const GroupRoleControl = ({ group, rowEditing }: { group: AccessGroup; rowEditing: GroupRowEditing }) => {
	const { roleRules } = useGroupRoleRules();
	const { drafts, editing, onDraftsChange, saveRow } = rowEditing;

	const updateRole = (nextRole: RoleId | "remove") => {
		if (drafts.some((draft) => groupKey(draft) === groupKey(group))) {
			onDraftsChange((current) =>
				changeDraftRole(current, (draft) => groupKey(draft) === groupKey(group), nextRole),
			);
			return;
		}
		void saveRow({ value: group.name, role: nextRole }, [groupRoleChange(group, nextRole)]);
	};

	return (
		<AccessRoleControl
			editing={editing}
			getRoleState={roleStateOf(roleRules)}
			onChange={updateRole}
			role={group.role}
			showManagedHint={false}
			value={group.name}
		/>
	);
};

export const GroupAccessSection = ({ rows, rowEditing }: { rows: AccessGroup[]; rowEditing: GroupRowEditing }) => {
	const draftKeys = new Set(rowEditing.drafts.map(groupKey));

	return (
		<AccessSection
			getKey={groupKey}
			renderRow={(group) => (
				<AccessGroupRow
					badges={
						<>
							{draftKeys.has(groupKey(group)) && <DraftBadge />}
							{group.isArchived && (
								<Badge focus="low" size="sm">
									{t("enterprise.admin.groups.archive.badge")}
								</Badge>
							)}
						</>
					}
					group={group}
					roleControl={<GroupRoleControl group={group} rowEditing={rowEditing} />}
					scrollKey={`group:${groupKey(group)}`}
				/>
			)}
			rows={rows}
			title={t("catalog.share.share-toggle.access.groups")}
		/>
	);
};

export const GroupSearchResults = ({
	accessGroups,
	onAdd,
	results,
	rowEditing,
}: {
	/** Groups that already have access and match the query. */
	accessGroups: AccessGroup[];
	onAdd: (group: GroupCandidate) => void;
	results: GroupCandidate[];
	rowEditing: GroupRowEditing;
}) => (
	<>
		<AccessSection
			getKey={groupKey}
			renderRow={(group) => <AccessGroupRow group={group} onClick={() => onAdd(group)} />}
			rows={results}
			title={t("catalog.share.share-toggle.access.organization-groups")}
		/>
		<AccessSection
			getKey={groupKey}
			renderRow={(group) => (
				<AccessGroupRow
					group={group}
					roleControl={<GroupRoleControl group={group} rowEditing={rowEditing} />}
				/>
			)}
			rows={accessGroups}
			title={t("catalog.share.share-toggle.access.group-participants")}
		/>
	</>
);

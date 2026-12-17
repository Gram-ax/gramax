import { GroupTypeBadge } from "@ext/enterprise/components/admin/settings/components/GroupTypeBadge";
import { ArchivedBadge } from "@ext/enterprise/components/admin/settings/members/components/ArchivedBadge";
import { WorkspaceOwnerBadge } from "@ext/enterprise/components/admin/settings/members/components/WorkspaceOwnerBadge";
import type { RoleValue } from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import type { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export const groupColumnId = "group";

export interface GroupColumnOptions<T> {
	header?: string;
	getLabel: (row: T) => string;
	getId: (row: T) => string;
	getSource?: (row: T) => GroupSource;
	getRole?: (row: T) => RoleValue;
	isWorkspaceOwner?: (row: T) => boolean;
	isArchived?: (row: T) => boolean;
}

export const groupColumn = <T,>(opts: GroupColumnOptions<T>): ColumnDef<T> => ({
	id: groupColumnId,
	accessorFn: opts.getLabel,
	header: opts.header ?? t("name"),
	meta: { cellClassName: "w-full" },
	cell: ({ row }) => {
		const item = row.original;

		const label = opts.getLabel(item);

		return (
			<div className="flex w-0 min-w-full items-center gap-1.5 [&>*:not(:first-child)]:shrink-0">
				<TextOverflowTooltip className="min-w-0" tooltipClassName="break-words">
					{label}
				</TextOverflowTooltip>
				{opts.getSource && (
					<GroupTypeBadge
						group={{ id: opts.getId(item), source: opts.getSource(item) }}
						role={opts.getRole?.(item)}
					/>
				)}
				{opts.isWorkspaceOwner?.(item) && <WorkspaceOwnerBadge />}
				{opts.isArchived?.(item) && <ArchivedBadge />}
			</div>
		);
	},
});

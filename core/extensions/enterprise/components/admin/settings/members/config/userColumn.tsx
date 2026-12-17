import validateEmail from "@core/utils/validateEmail";
import { InvalidEmailCell } from "@ext/enterprise/components/admin/settings/components/InvalidEmailCell";
import { ReportUser } from "@ext/enterprise/components/admin/settings/feedback/ReportUser";
import { WorkspaceOwnerBadge } from "@ext/enterprise/components/admin/settings/members/components/WorkspaceOwnerBadge";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import type { ColumnDef } from "@ui-kit/DataTable";

export const userColumnId = "user";

export interface UserColumnOptions<T> {
	header?: string;
	getName: (row: T) => string;
	getEmail?: (row: T) => string;
	getFullName?: (row: T) => string;
	isEditor?: (row: T) => boolean;
	isWorkspaceOwner?: (row: T) => boolean;
	showBadges?: boolean;
}

const isValidEmail = (value: string) => {
	const trimmed = value.trim();
	return trimmed.length === value.length && Boolean(validateEmail(trimmed));
};

export const userColumn = <T,>({
	getName,
	header,
	getEmail,
	getFullName,
	isEditor,
	isWorkspaceOwner,
	showBadges,
}: UserColumnOptions<T>): ColumnDef<T> => ({
	id: userColumnId,
	accessorFn: (row) => {
		const name = getName(row);
		const email = getEmail?.(row) ?? name;
		const fullName = getFullName?.(row)?.trim() ?? "";
		return fullName && fullName.toLowerCase() !== email.trim().toLowerCase() ? fullName : name;
	},
	header: header ?? t("user"),
	meta: { cellClassName: "w-full" },
	...(getFullName && {
		filterFn: (row, _columnId, filterValue) => {
			const query = String(filterValue ?? "")
				.trim()
				.toLowerCase();
			if (!query) return true;
			return (
				getName(row.original).toLowerCase().includes(query) ||
				(getFullName(row.original) ?? "").toLowerCase().includes(query)
			);
		},
	}),
	cell: ({ row }) => {
		const item = row.original;
		const label = getName(item);
		const email = getEmail?.(item) ?? label;
		const rawFullName = getFullName?.(item)?.trim() ?? "";
		const fullName = rawFullName.toLowerCase() === email.trim().toLowerCase() ? "" : rawFullName;

		return (
			<div className="flex w-0 min-w-full items-center gap-1.5 whitespace-nowrap [&>*:not(:first-child)]:shrink-0">
				{fullName && isValidEmail(email) ? (
					<ReportUser mail={email} name={fullName} />
				) : (
					<InvalidEmailCell value={email} />
				)}
				{!fullName && getEmail && email !== label && <span className="text-muted-foreground">{label}</span>}
				{showBadges && <UserBadges isEditor={isEditor?.(item)} isWorkspaceOwner={isWorkspaceOwner?.(item)} />}
			</div>
		);
	},
});

interface MemberBadgesProps {
	isEditor?: boolean;
	isWorkspaceOwner?: boolean;
}

const UserBadges = ({ isEditor, isWorkspaceOwner }: MemberBadgesProps) => (
	<>
		{isEditor && (
			<Badge focus="low" size="sm">
				{t("enterprise.admin.users.editor")}
			</Badge>
		)}
		{isWorkspaceOwner && <WorkspaceOwnerBadge />}
	</>
);

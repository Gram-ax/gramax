import { cn } from "@core-ui/utils/cn";
import type { RoleValue } from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { Group } from "../workspace/components/access/components/group/types/GroupTypes";
import {
	getGroupBadgeType,
	getGroupSourceLabel,
} from "../workspace/components/access/components/group/utils/groupUtils";

interface GroupTypeBadgeProps {
	group: Pick<Group, "id" | "source">;
	role?: RoleValue;
}

interface SsoRoleBadgeProps {
	label: string;
	role: RoleValue;
}

const iconSlotWidth = "w-[1.125rem]";

const isLicensedOnly = (role: RoleValue) => role !== "reader";

const SsoRoleBadge = ({ label, role }: SsoRoleBadgeProps) => {
	const licensed = isLicensedOnly(role);

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Badge
					className="gap-0 transition-[background-color,color]"
					focus="low"
					size="sm"
					status={licensed ? "warning" : "default"}
				>
					{label}
					<span
						className={cn(
							"flex overflow-hidden transition-[width,opacity] duration-200",
							licensed ? `${iconSlotWidth} opacity-100` : "w-0 opacity-0",
						)}
					>
						<Icon className="ml-1 size-3.5 shrink-0" icon="circle-alert" />
					</span>
				</Badge>
			</TooltipTrigger>
			{licensed && (
				<TooltipContent className="font-sans font-normal">
					{t("enterprise.admin.groups.sso-licensed-only-hint")}
				</TooltipContent>
			)}
		</Tooltip>
	);
};

// Trades width with the badge's icon slot, so a table column sized to its content does not jump while the badges before it slide.
export const GroupTypeBadgeSpacer = ({ group, role }: GroupTypeBadgeProps) => {
	if (getGroupBadgeType(group) !== "sso" || !role) return null;
	return (
		<span
			aria-hidden
			className={cn("shrink-0 transition-[width] duration-200", isLicensedOnly(role) ? "w-0" : iconSlotWidth)}
		/>
	);
};

export const GroupTypeBadge = ({ group, role }: GroupTypeBadgeProps) => {
	const badgeType = getGroupBadgeType(group);
	if (badgeType === "custom") return null;
	const label = getGroupSourceLabel(group);

	if (badgeType === "sso" && role) return <SsoRoleBadge label={label} role={role} />;

	return (
		<Badge focus="low" size="sm">
			{label}
		</Badge>
	);
};

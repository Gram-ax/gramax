import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { RoleRules } from "@ext/enterprise/components/admin/settings/members/model/roleRules";

export const roleStateOf =
	(rules: RoleRules) =>
	(role: RoleId): { disabled: boolean; hint?: string } => {
		const reason = rules.disabledReason(role) || undefined;
		return { disabled: Boolean(reason), hint: reason };
	};

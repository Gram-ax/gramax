import { getAccessRowId, type MemberAccess } from "@ext/enterprise/components/admin/settings/members/model/Member";
import { useResourceCatalogs } from "@ext/enterprise/components/admin/settings/resources/hooks/useResourceCatalogs";
import { repoColumn } from "@ext/enterprise/components/admin/settings/resources/model/repoColumn";
import { useCallback, useMemo } from "react";
import { type UseAccessDraftArgs, useAccessDraft } from "./useAccessDraft";

type UseMemberAccessDraftArgs = Omit<UseAccessDraftArgs<MemberAccess>, "getId">;

export const useMemberAccessDraft = (args: UseMemberAccessDraftArgs) => {
	const catalogs = useResourceCatalogs();
	const result = useAccessDraft({ ...args, getId: getAccessRowId });

	const add = useCallback(
		(grants: MemberAccess[]) => {
			result.add(grants);
		},
		[result.add],
	);

	const catalogColumn = useMemo(
		() =>
			repoColumn<MemberAccess>({
				catalogs,
				getValue: (row) => row.resourceId,
			}),
		[catalogs],
	);
	const columns = useMemo(() => [catalogColumn, ...result.columns], [catalogColumn, result.columns]);

	return { ...result, add, columns };
};

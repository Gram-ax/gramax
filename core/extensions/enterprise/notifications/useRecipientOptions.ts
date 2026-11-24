import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import type { GroupsSettings } from "@ext/enterprise/components/admin/settings/groups/types/GroupsComponentTypes";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import EnterpriseService from "@ext/enterprise/EnterpriseService";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import t from "@ext/localization/locale/translate";
import { Level, traced } from "@ext/loggers/opentelemetry";
import type { SearchSelectOption } from "@ui-kit/MultiSelect";
import { useCallback, useEffect, useState } from "react";

interface LoadOptionsParams {
	searchQuery: string;
}

export const toUserOptions = (emails: string[]): SearchSelectOption[] =>
	emails.map((email) => ({ value: email, label: email }));

const groupLabel = (id: string, name: string, archived?: boolean) =>
	archived ? `${name || id} (${t("enterprise.admin.groups.archive.badge")})` : name || id;

export const toRecipientIds = (options: SearchSelectOption[]): string[] =>
	options.map((option) => String(option.value));

export const useRecipientOptions = () => {
	const gesUrl = PageDataContextService.value.conf.enterprise?.gesUrl;
	const token = getEnterpriseSourceData(SourceDataService.value, gesUrl)?.token;

	const [enterpriseService] = useState(() => new EnterpriseService(gesUrl));
	const [enterpriseApi] = useState(() => new EnterpriseApi(gesUrl));
	const [groups, setGroups] = useState<GroupsSettings | null>(null);

	useEffect(() => {
		if (!token || !gesUrl) return;
		traced("recipients-load-groups", { level: Level.Internal }, () => enterpriseService.getConfig("groups", token))
			.then((result) => {
				if (result.data) setGroups(result.data);
			})
			.catch(() => {});
	}, [token, gesUrl, enterpriseService]);

	const loadGroupOptions = useCallback(
		async ({ searchQuery }: LoadOptionsParams) => {
			if (!groups) return { options: [] };
			const query = searchQuery.toLowerCase();
			return {
				options: Object.entries(groups)
					// An archived group is not offered; a subscription saved before the archive stays in toGroupOptions.
					.filter(([, group]) => !group.archived && group.name.toLowerCase().includes(query))
					.map(([id, group]) => ({ value: id, label: group.name || id })),
			};
		},
		[groups],
	);

	const loadUserOptions = useCallback(
		async ({ searchQuery }: LoadOptionsParams) => {
			if (!token || !searchQuery?.trim()) return { options: [] };
			try {
				const users = await traced("recipients-search-users", { level: Level.Internal }, () =>
					enterpriseApi.getUsers(searchQuery, token),
				);
				return {
					options: users.map((user) => ({
						value: user.email,
						label: `${user.email}${user.name ? ` (${user.name})` : ""}`.trim(),
					})),
				};
			} catch {
				return { options: [] };
			}
		},
		[token, enterpriseApi],
	);

	const toGroupOptions = useCallback(
		(ids: string[]): SearchSelectOption[] =>
			groups
				? ids
						.filter((id) => groups[id])
						.map((id) => ({ value: id, label: groupLabel(id, groups[id].name, groups[id].archived) }))
				: ids.map((id) => ({ value: id, label: id })),
		[groups],
	);

	return { groups, loadGroupOptions, loadUserOptions, toGroupOptions };
};

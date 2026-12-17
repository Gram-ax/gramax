import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import type { ClientAccess } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { useEffect, useMemo, useState } from "react";

const EMPTY_NAMES: ReadonlyMap<string, string> = new Map();

/** Names from SSO, by normalized email, of the people in the access list, the administrators and the current user. */
export const useMemberNames = ({
	access,
	currentUserEmail,
	lookupMemberNames,
	organizationMembers,
}: {
	access: ClientAccess | null;
	currentUserEmail?: string;
	lookupMemberNames?: (emails: string[]) => Promise<Array<{ email: string; name: string }>>;
	organizationMembers: GesCloudMember[];
}): { memberNames: ReadonlyMap<string, string>; isPending: boolean } => {
	const [state, setState] = useState<{
		lookup: typeof lookupMemberNames;
		names: ReadonlyMap<string, string>;
		resolved: ReadonlySet<string>;
	}>({ lookup: undefined, names: EMPTY_NAMES, resolved: new Set() });
	// A string key: the access reloads on every window focus, and the same emails must not ask SSO again.
	const namedEmails = useMemo(
		() =>
			[
				...new Set(
					[
						...[...(access?.users ?? []), ...(access?.externalUsers ?? [])].map((user) => user.value),
						...organizationMembers
							.filter((member) => member.isAdmin || member.isOwner)
							.map((member) => member.email),
						...(currentUserEmail ? [currentUserEmail] : []),
					].map(normalizeEmail),
				),
			].sort(),
		[access, organizationMembers, currentUserEmail],
	);
	const unresolvedEmailsKey = useMemo(
		() =>
			namedEmails.filter((email) => state.lookup !== lookupMemberNames || !state.resolved.has(email)).join("\n"),
		[lookupMemberNames, namedEmails, state.lookup, state.resolved],
	);
	const isPending = Boolean(lookupMemberNames && unresolvedEmailsKey);

	useEffect(() => {
		if (!lookupMemberNames || !unresolvedEmailsKey) return;
		const emails = unresolvedEmailsKey.split("\n");
		let active = true;
		const finish = (found?: Array<{ email: string; name: string }>) => {
			if (!active) return;
			setState((current) => {
				const sameLookup = current.lookup === lookupMemberNames;
				const names = new Map(sameLookup ? current.names : undefined);
				if (found) {
					for (const user of found) if (user.name) names.set(normalizeEmail(user.email), user.name);
				}
				const resolved = new Set(sameLookup ? current.resolved : undefined);
				for (const email of emails) resolved.add(email);
				return { lookup: lookupMemberNames, names, resolved };
			});
		};
		void lookupMemberNames(emails).then(finish, () => finish());
		return () => {
			active = false;
		};
	}, [lookupMemberNames, unresolvedEmailsKey]);

	return {
		memberNames: state.lookup === lookupMemberNames ? state.names : EMPTY_NAMES,
		isPending,
	};
};

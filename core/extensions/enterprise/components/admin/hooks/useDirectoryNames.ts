import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useCallback, useRef, useState } from "react";

const keyOf = (mail: string) => mail.trim().toLowerCase();

/** The full names of people known by their mails, from the user directory the «Users» page reads; asked once a mail. */
export const useDirectoryNames = () => {
	const { searchUsersByEmails } = useSettings();
	const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
	const asked = useRef(new Set<string>());

	const learn = useCallback(
		async (mails: string[]) => {
			const unknown = [...new Set(mails.map(keyOf))].filter((mail) => mail && !asked.current.has(mail));
			if (!unknown.length) return;
			for (const mail of unknown) asked.current.add(mail);
			const users = await searchUsersByEmails(unknown);
			const found = users
				.map((user) => {
					const mailKey = keyOf(user.email);
					const name = user.name?.trim() ?? "";
					return mailKey && name && name.toLowerCase() !== mailKey ? ([mailKey, name] as const) : null;
				})
				.filter((entry): entry is readonly [string, string] => entry !== null);
			if (found.length) setNames((known) => new Map([...known, ...found]));
		},
		[searchUsersByEmails],
	);

	const nameOf = useCallback((mail: string) => names.get(keyOf(mail)) ?? "", [names]);

	return { learn, nameOf };
};

import { renderPersonOption } from "@ui-kit/PersonLabel";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";

type DirectoryUserOption = SearchSelectOption & { name?: string };

/** A user of the GES directory as an option picked by mail; the label is what the search and the chosen tag show. */
export const toDirectoryUserOption = (user: { name: string; email: string }): DirectoryUserOption => ({
	value: user.email,
	label: `${user.email}${user.name ? ` (${user.name})` : ""}`.trim(),
	name: user.name,
});

export const renderDirectoryUserOption = renderPersonOption((option: DirectoryUserOption) => ({
	name: option.name,
	mail: String(option.value),
}));

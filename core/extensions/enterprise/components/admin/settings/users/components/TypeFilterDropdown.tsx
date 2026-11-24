import type { FilterTypeOption } from "@ext/enterprise/components/admin/settings/users/hooks/useUserList";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@ui-kit/Select";

/** Users filter by role; groups also by archive state. */
type TypeFilterOption = FilterTypeOption | "archived";

type TypeFilterValue<T extends TypeFilterOption = FilterTypeOption> = T | null;

interface TypeFilterDropdownProps<T extends TypeFilterOption> {
	// The options are inferred from `types` only: without it a filter is the users one.
	selectedType: NoInfer<TypeFilterValue<T>>;
	onSelectType: (value: NoInfer<TypeFilterValue<T>>) => void;
	types?: readonly T[];
}

export const TypeFilterDropdown = <T extends TypeFilterOption = FilterTypeOption>(
	props: TypeFilterDropdownProps<T>,
) => {
	const { selectedType, onSelectType, types = ["editor", "owner"] as T[] } = props;

	const typeLabels: Record<TypeFilterOption, string> = {
		editor: t("enterprise.admin.users.editors"),
		owner: t("enterprise.admin.roles.workspaceOwners"),
		guest: t("enterprise.admin.guests.guests"),
		archived: t("enterprise.admin.groups.archive.filter"),
	};

	return (
		<Select
			onValueChange={(x) => {
				onSelectType(x === "all" ? null : (x as TypeFilterValue<T>));
			}}
			value={selectedType ?? "all"}
		>
			<SelectTrigger className="w-auto min-w-0 gap-2">
				<Icon icon="filter" />
				{selectedType ? typeLabels[selectedType] : t("enterprise.admin.all")}
			</SelectTrigger>
			<SelectContent className="font-sans font-normal">
				<SelectItem value="all">{t("enterprise.admin.all")}</SelectItem>
				{types.map((type) => (
					<SelectItem key={type} value={type}>
						{typeLabels[type]}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
};

import { PORTAL_KEYS } from "@core/FileStructue/Catalog/portalProps";
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import t from "@ext/localization/locale/translate";
import { Switch } from "@ui-kit/Switch";
import { type UseFormReturn, useWatch } from "react-hook-form";
import { CatalogSettingRow } from "../CatalogSettingRow";

export const PortalSettings = ({ form }: { form: UseFormReturn<FormData> }) => {
	const portal = useWatch({ control: form.control, name: "portal" });

	return (
		<>
			{PORTAL_KEYS.map((name) => (
				<CatalogSettingRow
					control={
						<Switch
							aria-label={t(`forms.catalog-edit-props.props.portal.${name}.name`)}
							checked={portal[name]}
							onCheckedChange={(next) => form.setValue(`portal.${name}`, next, { shouldDirty: true })}
							size="sm"
						/>
					}
					id={`portal.${name}`}
					key={name}
					layout="inline"
				/>
			))}
		</>
	);
};

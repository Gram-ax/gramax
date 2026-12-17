import { FORM_DATA_QA } from "@ext/catalog/actions/propsEditor/consts/form";
import { useFormSelectValues } from "@ext/catalog/actions/propsEditor/hooks/useFormSelectValues";
import useReformatCatalog from "@ext/catalog/actions/reformat/useReformatCatalog";
import t from "@ext/localization/locale/translate";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { CatalogSettingField, CatalogSettingRow } from "../CatalogSettingRow";

const ReformatButton = () => {
	const { isRunning, askToReformat } = useReformatCatalog();

	return (
		<Button disabled={isRunning} onClick={askToReformat} type="button" variant="outline">
			{isRunning ? <Loader className="px-0" size="sm" /> : <Icon icon="brush-cleaning" />}
			{t("forms.catalog-extended-edit-props.props.reformat.action")}
		</Button>
	);
};

export const AdvancedSettings = () => {
	const { syntaxes } = useFormSelectValues();
	const isStorageConnected = useIsStorageConnected();

	return (
		<>
			<CatalogSettingField
				controlWidth="field"
				id="syntax"
				layout="inline"
				render={(field) => (
					<Select defaultValue={field.value || undefined} onValueChange={field.onChange}>
						<SelectTrigger data-qa={FORM_DATA_QA.SYNTAX}>
							<SelectValue
								placeholder={t("forms.catalog-extended-edit-props.props.syntax.placeholder")}
							/>
						</SelectTrigger>
						<SelectContent>
							{syntaxes.map(({ value, children }) => (
								<SelectItem data-qa={FORM_DATA_QA.CLICKABLE} key={value} value={value}>
									{children}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			/>
			<CatalogSettingRow
				control={<ReformatButton />}
				descriptionSuffix={
					isStorageConnected && (
						<span className="block pt-1">{t("forms.catalog-extended-edit-props.props.reformat.team")}</span>
					)
				}
				id="reformat"
				layout="inline"
			/>
		</>
	);
};

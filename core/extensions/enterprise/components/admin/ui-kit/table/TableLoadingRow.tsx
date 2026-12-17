import t from "@ext/localization/locale/translate";
import { Loader } from "@ui-kit/Loader";
import { TableCell, TableRow } from "@ui-kit/Table";

interface TableLoadingRowProps {
	colSpan: number;
}

export const TableLoadingRow = ({ colSpan }: TableLoadingRowProps) => {
	return (
		<TableRow>
			<TableCell className="h-[84px] text-center" colSpan={colSpan}>
				<Loader>{t("loading")}</Loader>
			</TableCell>
		</TableRow>
	);
};

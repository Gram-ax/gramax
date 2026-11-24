import t from "@ext/localization/locale/translate";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	DropdownMenuTriggerButton,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { type MetricsExportRequest, type MetricsExportTitles, useMetricsExport } from "./useMetricsExport";

export type MetricsExportFormat = "csv" | "xlsx";
export type MetricsExportLocale = "en" | "ru";

interface MetricsExportActionsMenuProps {
	disabled: boolean;
	fileName: string;
	onExport: MetricsExportRequest;
	titles?: MetricsExportTitles;
}

const MetricsExportActionsMenu = ({ disabled, fileName, onExport, titles }: MetricsExportActionsMenuProps) => {
	const { isExporting, download } = useMetricsExport(
		fileName,
		onExport,
		titles ?? { process: t("metrics.export.process"), error: t("metrics.export.error") },
	);

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<DropdownMenuTriggerButton
					aria-label={t("actions")}
					className="h-9 w-9 p-0"
					disabled={disabled || isExporting}
					tooltip={t("actions")}
					variant="outline"
				>
					<Icon icon="ellipsis" size="md" />
				</DropdownMenuTriggerButton>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-40 font-sans font-normal">
				<DropdownMenuItem onSelect={() => void download("xlsx")}>
					<Icon icon="file-output" size="sm" />
					{t("metrics.export.title")} XLSX
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => void download("csv")}>
					<Icon icon="file-output" size="sm" />
					{t("metrics.export.title")} CSV
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default MetricsExportActionsMenu;

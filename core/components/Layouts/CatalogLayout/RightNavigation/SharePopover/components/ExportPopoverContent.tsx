import {
	exportChoiceFor,
	exportFileContentKeys,
	exportTargetFor,
	getExportItemFromLinks,
	getTemplateNames,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/exportChoice";
import { useShareExportStore } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareExportStore";
import type {
	ExportFileFormat,
	ExportLevel,
	SharePopoverPreferences,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useCreepingPercent } from "@core-ui/hooks/useCreepingPercent";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import type { ExportParams } from "@ext/export/ExportParams";
import t from "@ext/localization/locale/translate";
import { RadioGroup } from "@ui-kit/RadioGroup";
import { useMemo } from "react";
import { ExportFormatCard } from "./ExportFormatCard";
import { ExportOptions } from "./ExportOptions";
import { LevelTabs } from "./LevelTabs";
import { ShareProgressButton } from "./ShareProgressButton";

const EXPORT_LEVEL_ORDER: ExportLevel[] = ["catalog", "category", "article"];

export const ExportPopoverContent = ({
	itemRefPath,
	onPreferencesChange,
	preferences,
}: {
	/** The article or section to export besides the catalog. */
	itemRefPath?: string;
	preferences: SharePopoverPreferences;
	onPreferencesChange: (preferences: Partial<SharePopoverPreferences>) => void;
}) => {
	const page = PageDataContextService.value;
	const apiUrlCreator = useApiUrlCreator();
	const { isDocportal, isStatic, isTauri, isWeb } = usePlatform();
	const catalog = useCatalogPropsStore((state) => state.data);
	const itemLinks = useItemLinks();
	const { article, category } = useMemo(
		() => getExportItemFromLinks(itemLinks, itemRefPath),
		[itemLinks, itemRefPath],
	);
	const canUseZip = isWeb || isTauri;
	const levels = useMemo<ExportLevel[]>(
		() => ["catalog", ...(category ? (["category"] as const) : []), ...(article ? (["article"] as const) : [])],
		[article, category],
	);
	const pdfTemplates = getTemplateNames(page.pdfTemplates);
	const wordTemplates = getTemplateNames(page.wordTemplates);

	const choice = exportChoiceFor({ canUseZip, levels, preferences });
	const target = exportTargetFor({ article, catalog, category, level: choice.level });

	const view = useShareExportStore((state) => state.view);
	const progress = useShareExportStore((state) => state.progress);
	const canCancel = useShareExportStore((state) => state.canCancel);
	const activeJob = useShareExportStore((state) => state.activeJob);
	const startExport = useShareExportStore((state) => state.start);
	const cancel = useShareExportStore((state) => state.cancel);

	const isExporting = view === "progress";
	const level = activeJob?.level ?? choice.level;
	const format = activeJob?.format ?? choice.format;
	const displayLevels =
		activeJob && !levels.includes(activeJob.level)
			? EXPORT_LEVEL_ORDER.filter(
					(exportLevel) => exportLevel === activeJob.level || levels.includes(exportLevel),
				)
			: levels;
	const canExportZip = choice.canExportZip || format === "zip";
	const displayProgress = useCreepingPercent(progress, isExporting && format === "docx" ? "creep" : "exact");

	const start = (params?: ExportParams) =>
		startExport(
			{ catalogName: catalog.name, format: choice.format, level: choice.level, target },
			{ apiUrlCreator, catalog, isBufferPlatform: isDocportal || isStatic },
			params,
		);

	return (
		<div className="space-y-4 px-2 py-3">
			<p className="text-xs text-muted-foreground">{t("catalog.share.export-content-description")}</p>
			<LevelTabs
				ariaLabel={t("catalog.share.export-level")}
				levels={displayLevels.map((exportLevel) => ({ level: exportLevel, disabled: isExporting }))}
				onChange={(exportLevel) => onPreferencesChange({ exportLevel })}
				value={level}
			/>
			<RadioGroup
				aria-label={t("catalog.share.export-format")}
				disabled={isExporting}
				onValueChange={(exportFormat: ExportFileFormat) => onPreferencesChange({ exportFormat })}
				value={format}
			>
				<ExportFormatCard
					checked={format === "pdf"}
					description={t("catalog.share.export-formats.pdf-description")}
					title="PDF"
					value="pdf"
				/>
				<ExportFormatCard
					checked={format === "docx"}
					description={t("catalog.share.export-formats.docx-description")}
					title={t("catalog.share.export-formats.docx-title")}
					value="docx"
				/>
				{canExportZip && (
					<ExportFormatCard
						checked={format === "zip"}
						description={t("catalog.share.export-formats.zip-description")}
						title={t("catalog.share.export-formats.zip-title")}
						value="zip"
					/>
				)}
			</RadioGroup>
			{format !== "zip" && (
				<ExportOptions
					disabled={isExporting}
					format={format}
					isCategoryItem={level === "article" && !!category}
					key={format}
					onSubmit={(params) => void start(params)}
					scope={level}
					templates={format === "pdf" ? pdfTemplates : wordTemplates}
				/>
			)}
			<p className="text-xs text-muted-foreground">
				{exportFileContentKeys(format, level)
					.map((key) => t(key))
					.join(" ")}
			</p>
			<ShareProgressButton
				canCancel={canCancel}
				cancelLabel={t("cancel")}
				doneLabel={t("catalog.share.export-downloaded")}
				form={format === "zip" ? undefined : "share-export-form"}
				idleIcon="download"
				idleLabel={t(`catalog.share.export-download.${format}`)}
				onCancel={cancel}
				onClick={format === "zip" ? () => void start() : undefined}
				progress={displayProgress}
				progressLabel={t("catalog.share.export-progress")}
				testIdPrefix="export"
				view={view}
			/>
		</div>
	);
};

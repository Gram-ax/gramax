import type { ExportLevel } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { Tabs, TabsList, TabsTrigger } from "@ui-kit/Tabs";
import type { ReactNode } from "react";

const levelLabels: Record<ExportLevel, TranslationKey> = {
	catalog: "catalog.share.share-toggle.catalog",
	category: "catalog.share.share-toggle.category",
	article: "catalog.share.share-toggle.article",
};

/** Catalog, section or article: what the link or the export covers. */
export const LevelTabs = <L extends ExportLevel>({
	ariaLabel,
	levels,
	onChange,
	value,
}: {
	ariaLabel: string;
	/** `icon` follows the label, as a mark on the level. */
	levels: { level: L; disabled?: boolean; icon?: ReactNode }[];
	onChange: (level: L) => void;
	value: L;
}) => (
	<Tabs onValueChange={(next) => onChange(next as L)} value={value}>
		<TabsList aria-label={ariaLabel} className="w-full h-9 lg:h-9 p-0.5">
			{levels.map(({ level, disabled, icon }) => (
				<TabsTrigger
					className="flex-1 gap-1.5 !py-0.5 h-8 data-[state=active]:bg-primary-bg"
					disabled={disabled}
					key={level}
					value={level}
				>
					{t(levelLabels[level])}
					{icon}
				</TabsTrigger>
			))}
		</TabsList>
	</Tabs>
);

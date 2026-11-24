import { useExternalLink } from "@core-ui/hooks/useExternalLink";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import {
	LinkMenuArticleChooser,
	LinkMenuCatalogChooser,
} from "@ext/markdown/elements/link/edit/components/LinkMenu/EditLinkMenu/LinkMenuChoosers";
import { LinkMenuInput } from "@ext/markdown/elements/link/edit/components/LinkMenu/EditLinkMenu/LinkMenuInput";
import { Command, CommandEmpty, CommandItem, CommandList, CommandSeparator } from "@ui-kit/Command";
import { Icon } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { type FormEvent, memo, useCallback, useEffect, useState } from "react";
import type { LinkMenuMode } from "../LinkMenu";

interface EditLinkMenuProps {
	/** The catalog the menu opens in; without it, the catalog of the open article, or the catalog list outside one. */
	catalogName?: string;
	defaultValue: string;
	hasError: boolean;
	setMode: (mode: LinkMenuMode) => void;
	onDelete: () => void;
	onUpdate: (relativePath: string, newHref: string) => void;
}

export const EditLinkMenu = memo((props: EditLinkMenuProps) => {
	const { defaultValue, catalogName: initialCatalogName, hasError, setMode, onDelete, onUpdate } = props;
	const { catalogName } = useCatalogPropsStore((state) => {
		return {
			catalogName: state.data?.name,
		};
	}, "shallow");
	const [selectedCatalogName, setSelectedCatalogName] = useState<string>(initialCatalogName || catalogName);
	const [value, setValue] = useState(defaultValue);
	const [isExternalLink, externalLink, updateLink] = useExternalLink(value);
	const isCurrentCatalog = selectedCatalogName === catalogName;
	const isEmbedded = !catalogName;
	const [selectedCommand, setSelectedCommand] = useState("");

	useEffect(() => {
		setValue(defaultValue);
	}, [defaultValue]);

	const onValueChange = useCallback(
		(event: FormEvent<HTMLInputElement>) => {
			const newValue = (event.target as HTMLInputElement).value;
			setValue(newValue);
			updateLink(newValue);
		},
		[updateLink],
	);

	const handleConfirm = useCallback(() => {
		if (isExternalLink) onUpdate(externalLink, externalLink);
	}, [isExternalLink, externalLink, onUpdate]);

	// The text typed to find a catalog would go on to filter its articles and flatten their tree.
	const selectCatalog = useCallback(
		(name: string | null) => {
			setSelectedCatalogName(name);
			if (isEmbedded) setValue("");
		},
		[isEmbedded],
	);

	const changeMode = useCallback(
		(mode: LinkMenuMode) => {
			setMode(mode);
			if (!defaultValue?.length || hasError) onDelete();
		},
		[setMode, onDelete, defaultValue, hasError],
	);

	return (
		<ComponentVariantProvider variant="glass">
			<Command
				className={cn("w-full md:w-72 max-h-[min(18.75rem,60vh)] rounded-lg")}
				onValueChange={setSelectedCommand}
				role="toolbar"
				shouldFilter={false}
				value={selectedCommand}
			>
				<LinkMenuInput
					isSearchCatalogs={isEmbedded ? !selectedCatalogName : !isCurrentCatalog}
					onConfirm={handleConfirm}
					onValueChange={onValueChange}
					setMode={changeMode}
					value={value}
				/>
				<CommandList>
					<CommandEmpty>{t("list.no-results-found")}</CommandEmpty>
					{!isExternalLink && selectedCatalogName && (
						<LinkMenuArticleChooser
							catalogName={selectedCatalogName}
							isCurrentCatalog={isCurrentCatalog}
							onCurrentOptionValue={setSelectedCommand}
							onUpdate={onUpdate}
							searchValue={value}
						/>
					)}
					{!isExternalLink && !selectedCatalogName && (
						<LinkMenuCatalogChooser
							catalogName={selectedCatalogName}
							preserveEmpty={!isEmbedded}
							searchValue={value}
							setCatalogName={selectCatalog}
						/>
					)}
					{!isExternalLink && selectedCatalogName && (
						<>
							<CommandSeparator />
							<div className="p-1">
								<CommandItem
									className="px-2 py-1 h-7"
									onSelect={() => selectCatalog(null)}
									value="other-catalogs"
								>
									<div className="flex items-center gap-2">
										<Icon className="w-3.5 h-3.5" icon="folders" />
										<span className="text-xs whitespace-nowrap truncate">
											{t("editor.link.other-catalogs")}
										</span>
									</div>
								</CommandItem>
							</div>
						</>
					)}
					{isExternalLink && (
						<div className="p-1">
							<CommandItem
								className="px-2 py-1 overflow-hidden max-w-full"
								onSelect={() => onUpdate(externalLink, externalLink)}
							>
								<div className="flex items-center gap-2 truncate">
									<Icon className="w-3.5 h-3.5" icon="globe" />
									<span className="truncate whitespace-nowrap text-xs">{externalLink}</span>
								</div>
							</CommandItem>
						</div>
					)}
				</CommandList>
			</Command>
		</ComponentVariantProvider>
	);
});

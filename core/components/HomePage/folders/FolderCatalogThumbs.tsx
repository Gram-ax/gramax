import t, { pluralize } from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { Avatar, AvatarFallback } from "@ui-kit/Avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useMemo } from "react";
import type { HomeFolder } from "../utils/homeLayoutTypes";
import { FolderCatalogThumb, neutralThumbBackground } from "./FolderCatalogThumb";

const MAX_VISIBLE_THUMBS = 3;
const MAX_MORE_COUNT = 9;
const avatarStackClassName = "flex -space-x-2 mt-auto *:border *:border-primary-border *:bg-primary-bg";

export const catalogsLabel = (n: number) =>
	pluralize(n, {
		one: t("folder-catalogs-count-one"),
		few: t("folder-catalogs-count-few"),
		many: t("folder-catalogs-count-many"),
	});

interface FolderCatalogThumbsProps {
	folder: HomeFolder;
	linkByName: Record<string, CatalogLink>;
}

export const FolderCatalogThumbs = ({ folder, linkByName }: FolderCatalogThumbsProps) => {
	const { shown, hidden, moreCount } = useMemo(() => {
		const shown = folder.items.slice(0, MAX_VISIBLE_THUMBS);
		const hidden = folder.items.slice(MAX_VISIBLE_THUMBS);
		const moreCount = Math.min(hidden.length, MAX_MORE_COUNT);

		return { shown, hidden, moreCount };
	}, [folder.items]);

	return (
		<div className={avatarStackClassName}>
			{shown.map((name) => (
				<FolderCatalogThumb key={name} link={linkByName[name]} name={name} />
			))}
			{moreCount > 0 && (
				<Tooltip>
					<TooltipTrigger asChild>
						<Avatar
							onClick={(e) => e.stopPropagation()}
							onPointerDown={(e) => e.stopPropagation()}
							size="lg"
						>
							<AvatarFallback style={{ background: neutralThumbBackground }}>+{moreCount}</AvatarFallback>
						</Avatar>
					</TooltipTrigger>
					<TooltipContent className="px-3 pb-3 pt-2.5" collisionPadding={8} side="top" sideOffset={8}>
						<div className="text-sm font-medium text-inverse-primary-fg">
							{t("folder-more-catalogs")} {catalogsLabel(hidden.length)}
						</div>
						<div className="mt-1 max-w-72 text-xs leading-5 text-inverse-secondary-fg">
							{hidden.map((name) => linkByName[name]?.title || name).join(", ")}
						</div>
					</TooltipContent>
				</Tooltip>
			)}
		</div>
	);
};

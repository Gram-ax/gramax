import type { CatalogLogo } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import Workspace from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { resolveRawLogo } from "@ext/catalog/logo/catalogLogoIcon";
import { type CatalogLink, isCloningStatus, isNotLoadedStatus } from "@ext/navigation/NavigationLinks";
import { useTheme } from "@ext/Theme/useTheme";
import { Avatar, AvatarFallback, getAvatarFallback } from "@ui-kit/Avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { CatalogLogoContent } from "../CardParts/CardLogo";
import fetchLogoImage from "../CardParts/fetchLogoImage";
import useAvailableCatalogLogo from "../CardParts/useAvailableCatalogLogo";
import useCachedLogo from "../CardParts/useCachedLogo";

export const neutralThumbBackground = "var(--color-code-copy-bg)";

interface FolderCatalogThumbProps {
	link?: CatalogLink;
	name: string;
}

export const FolderCatalogThumb = ({ link, name }: FolderCatalogThumbProps) => {
	const title = link?.title || name;
	const cardColor = link?.style ? `var(--color-card-bg-${link.style})` : neutralThumbBackground;
	const logo = link?.logo;
	const rawLogo = resolveRawLogo(logo);
	const hasFileLogo = Boolean(logo && !rawLogo && !isNotLoadedStatus(link?.status));

	const apiUrlCreator = useApiUrlCreator();
	const workspacePath = Workspace.current()?.path;
	const theme = useTheme();
	const { isDocportal } = usePlatform();
	// a catalog that is still cloning has no logo file yet, and "no logo" would stay in the cache after it lands
	const canFetchLogo = hasFileLogo && !isDocportal && !isCloningStatus(link?.status);
	const fetchedLogo = useCachedLogo(canFetchLogo ? JSON.stringify(["thumb", workspacePath, name, theme]) : null, () =>
		fetchLogoImage(apiUrlCreator.getLogoUrl(name, theme)),
	);
	// next and docportal serve the logo over HTTP, so its URL is the image and is there on the first render
	const imageLogo =
		hasFileLogo && isDocportal ? { src: apiUrlCreator.getLogoUrl(name, theme).toString() } : fetchedLogo;
	const availableLogo = useAvailableCatalogLogo(link);

	const catalogLogo: CatalogLogo | null = isNotLoadedStatus(link?.status) ? availableLogo : (rawLogo ?? imageLogo);

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Avatar aria-label={title} role="img" size="lg">
					<AvatarFallback style={{ background: cardColor }}>
						{catalogLogo ? (
							<CatalogLogoContent className="m-0 size-5 text-base" logo={catalogLogo} />
						) : (
							getAvatarFallback(title)
						)}
					</AvatarFallback>
				</Avatar>
			</TooltipTrigger>
			<TooltipContent className="px-3 pb-3 pt-2.5" collisionPadding={8} side="top" sideOffset={8}>
				<div className="flex max-w-72 flex-col items-start gap-1">
					<span className="text-sm font-medium text-inverse-primary-fg">{title}</span>
					{link?.description && (
						<span className="line-clamp-2 text-xs text-inverse-secondary-fg">{link.description}</span>
					)}
				</div>
			</TooltipContent>
		</Tooltip>
	);
};

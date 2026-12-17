import { useShareUrl } from "@core-ui/hooks/useShareUrl";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import t from "@ext/localization/locale/translate";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";

export const CopyArticleLinkTrigger = ({ pathname }: { pathname: string }) => {
	const shareUrl = useShareUrl(pathname);

	return (
		<DropdownMenuItem onSelect={() => void tryCopyToClipboard(shareUrl)}>
			<Icon icon="link" />
			{t("catalog.share.menu.article")}
		</DropdownMenuItem>
	);
};

import { useRouter } from "@core/Api/useRouter";
import Url from "@core-ui/ApiServices/Types/Url";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import SearchQueryService from "@ext/serach/components/SearchQueryContext";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";

export const SearchInScopeTrigger = ({ itemLink, isCategory }: { itemLink: ItemLink; isCategory: boolean }) => {
	const router = useRouter();
	const { requestOpen } = SearchQueryService.value;
	const label = isCategory ? t("search.search-in-category") : t("search.search-in-article");

	return (
		<DropdownMenuItem
			onSelect={() => {
				requestOpen("article");
				router.setUrl(Url.from({ pathname: itemLink.pathname }), { keepSticky: true });
			}}
		>
			<Icon icon="search" />
			{label}
		</DropdownMenuItem>
	);
};

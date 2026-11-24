import SwitchContentLanguage from "@ext/localization/actions/SwitchContentLanguage";
import { useContentLanguageVisibility } from "@ext/localization/actions/useContentLanguageVisibility";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { CollapsedRightNavigation } from "./CollapsedRightNavigation";
import { useCollapsedRightNavigationContent } from "./useCollapsedRightNavigationContent";

export const ContentLanguageToolbar = () => {
	const isLanguageVisible = useContentLanguageVisibility();
	const navigationContent = useCollapsedRightNavigationContent();

	if (!isLanguageVisible && !navigationContent.hasContent) return null;

	return (
		<GlassToolbar>
			<SwitchContentLanguage triggerVariant="glass" />
			<CollapsedRightNavigation content={navigationContent} />
		</GlassToolbar>
	);
};

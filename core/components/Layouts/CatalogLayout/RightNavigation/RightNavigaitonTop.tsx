import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import { GesCloudSignInOut } from "@ext/enterprise-cloud/components/SignInOut/GesCloudSignInOut";
import { useIsGesCloudMode } from "@ext/enterprise-cloud/utils/useIsGesCloudMode";
import UserMenu from "@ext/settings/components/UserMenu";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import type { CSSProperties } from "react";
import { VIEWPORT_PADDING } from "../../../../ui-kit/lib/floating";
import { ContentLanguageToolbar } from "./ContentLanguageToolbar";
import { COLLAPSED_RIGHT_NAVIGATION_CONTENT_CLASS_NAME, RIGHT_NAVIGATION_WIDTH } from "./constants";
import { SearchToolbar } from "./SearchToolbar";
import { ShareComponent } from "./SharePopover/ShareComponent";
import { ThemeButton } from "./ThemeButton";

interface RightNavigationTopContentProps {
	isEnterprise: boolean;
	isGesCloudMode: boolean;
	/** A catalog that is not there has nothing to search or switch: only the account control stays. */
	catalogNotFound?: boolean;
	catalogName?: string;
}

const AccountControl = ({ isEnterprise, isGesCloudMode }: RightNavigationTopContentProps) => {
	if (isGesCloudMode) return <GesCloudSignInOut showThemeToggle triggerVariant="glass" />;
	if (isEnterprise) return <UserMenu showThemeToggle triggerVariant="glass" />;
	return <ThemeButton />;
};

export const RightNavigationTopContent = ({
	isEnterprise,
	isGesCloudMode,
	catalogNotFound,
	catalogName,
}: RightNavigationTopContentProps) => (
	<div
		className="pointer-events-auto absolute z-[var(--z-index-header-navigation)]"
		style={{
			right: VIEWPORT_PADDING,
			top: `calc(var(--catalog-titlebar-offset-right,0rem) + ${VIEWPORT_PADDING}px)`,
		}}
	>
		<div
			className="flex w-auto items-center justify-end gap-2 [@container_catalog-viewport_(min-width:_1024px)]:[html[data-left-sidebar-pinned=true]_&]:w-[var(--right-navigation-width)]"
			data-testid="right-navigation-top-controls"
			style={{ "--right-navigation-width": `${RIGHT_NAVIGATION_WIDTH}px` } as CSSProperties}
		>
			{!catalogNotFound && (
				<>
					{/* The layout outlives a catalog switch: unsent invitations of one catalog must not reach the next one. */}
					<ShareComponent key={catalogName} />
					<SearchToolbar />
					<div className={COLLAPSED_RIGHT_NAVIGATION_CONTENT_CLASS_NAME}>
						<ContentLanguageToolbar />
					</div>
				</>
			)}
			<GlassToolbar className="shrink-0" variant="single">
				<AccountControl isEnterprise={isEnterprise} isGesCloudMode={isGesCloudMode} />
			</GlassToolbar>
		</div>
	</div>
);

export const RightNavigationTop = () => {
	const isEnterprise = useIsEnterprise();
	const isGesCloudMode = useIsGesCloudMode();
	const catalogNotFound = useCatalogPropsStore((state) => state.data?.notFound);
	const catalogName = useCatalogPropsStore((state) => state.data?.name);

	return (
		<ComponentVariantProvider variant="glass">
			<RightNavigationTopContent
				catalogName={catalogName}
				catalogNotFound={catalogNotFound}
				isEnterprise={isEnterprise}
				isGesCloudMode={isGesCloudMode}
			/>
		</ComponentVariantProvider>
	);
};

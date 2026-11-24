import Link from "@components/Atoms/Link";
import { useHomeLink } from "@components/HomePage/hooks/useHomeLink";
import type Url from "@core-ui/ApiServices/Types/Url";
import { SIDEBAR_TRIGGER_ATTR } from "@core-ui/hooks/useSidebarFloating";
import t from "@ext/localization/locale/translate";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { useSidebar } from "@ui-kit/Sidebar";
import { VIEWPORT_PADDING } from "../../../../ui-kit/lib/floating";

const sidebarTriggerProps = { [SIDEBAR_TRIGGER_ATTR]: true };

const HomePageButton = ({ href }: { href: Url }) => (
	<GlassToolbarButton asChild focusable tooltipText={t("home")}>
		<Link dataQa="home-page-button" href={href}>
			<GlassToolbarIcon icon="grip" />
		</Link>
	</GlassToolbarButton>
);

export const CollapsedNavigationToolbar = () => {
	const { toggleSidebar } = useSidebar();
	const home = useHomeLink();

	return (
		<GlassToolbar
			className="fixed"
			style={{
				left: VIEWPORT_PADDING,
				top: `calc(var(--catalog-titlebar-offset,0rem) + ${VIEWPORT_PADDING}px)`,
				zIndex: "var(--z-index-toolbar)",
			}}
			variant={home ? "default" : "single"}
		>
			{home && <HomePageButton href={home} />}
			<GlassToolbarButton
				onClick={toggleSidebar}
				tooltipSide="right"
				tooltipText={t("left-navigation.expand")}
				{...sidebarTriggerProps}
			>
				<GlassToolbarIcon icon="panel-left" />
			</GlassToolbarButton>
		</GlassToolbar>
	);
};

export default CollapsedNavigationToolbar;

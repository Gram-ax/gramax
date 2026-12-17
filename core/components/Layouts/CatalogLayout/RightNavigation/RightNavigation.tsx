import Button, { TextSize } from "@components/Atoms/Button/Button";
import { ButtonStyle } from "@components/Atoms/Button/ButtonStyle";
import { ArticlePropertiesSection } from "@components/Layouts/CatalogLayout/RightNavigation/sections/ArticlePropertiesSection";
import { CatalogSection } from "@components/Layouts/CatalogLayout/RightNavigation/sections/CatalogSection";
import { LinksSection } from "@components/Layouts/CatalogLayout/RightNavigation/sections/LinksSection";
import IconLink from "@components/Molecules/IconLink";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import { useAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import t from "@ext/localization/locale/translate";
import TableOfContents from "@ext/navigation/article/render/TableOfContents";
import { useRef } from "react";
import { tv } from "tailwind-variants";
import { VIEWPORT_PADDING } from "../../../../ui-kit/lib/floating";
import { useCanSeeNavigationBottom } from "../useCanSeeNavigationBottom";
import { RIGHT_NAVIGATION_PANEL_INSET, RIGHT_NAVIGATION_WIDTH } from "./constants";

const asideStyles = tv({
	base: [
		"flex min-h-0 w-full flex-1 flex-col space-y-6 overflow-hidden",
		// A flex column under max-h-fit collapses its scroller to 0 in WebKit; share-height sections lay out as grids.
		"[&>[data-share-height]]:max-h-fit [&>[data-share-height]]:flex-[1_1_0]",
	],
});

const gramaxLinkStyles = tv({
	base: "w-full flex shrink-0 justify-end items-end mt-[2em]",
});

const gramaxLinkTextStyles = tv({
	base: "opacity-60 hover:opacity-100",
});

const RightNavigation = (): JSX.Element => {
	const ref = useRef<HTMLDivElement>(null);
	const errorCode = useArticlePropsStore((s) => s.data?.errorCode);
	const showArticleActions = errorCode !== 500;
	const { isDocportal } = usePlatform();
	const canSeeNavigationBottom = useCanSeeNavigationBottom();
	const isAgentChatOpen = useAgentChatIsOpen();
	const { showToggle: isAgentVisible } = useAgentChatVisibility(isAgentChatOpen);
	const hasBottomControls = canSeeNavigationBottom || (isDocportal && isAgentVisible);

	return (
		<div
			className="article-right-sidebar pointer-events-auto ml-auto flex h-full min-h-0 flex-1 flex-col bg-[var(--color-article-bg)]"
			ref={ref}
			style={{
				paddingTop: `calc(var(--catalog-titlebar-offset-right,0rem) + ${RIGHT_NAVIGATION_PANEL_INSET}px)`,
				paddingBottom: hasBottomControls ? RIGHT_NAVIGATION_PANEL_INSET : VIEWPORT_PADDING,
				paddingLeft: VIEWPORT_PADDING,
				marginRight: VIEWPORT_PADDING,
				width: RIGHT_NAVIGATION_WIDTH + VIEWPORT_PADDING,
			}}
		>
			<aside className={asideStyles()}>
				<CatalogSection />
				{showArticleActions && <ArticlePropertiesSection />}
				{showArticleActions && <TableOfContents className="min-h-0 overflow-y-auto px-3" />}
				<LinksSection />
			</aside>
			{isDocportal && (
				<div className={gramaxLinkStyles()}>
					<Button buttonStyle={ButtonStyle.transparent} textSize={TextSize.XS}>
						<IconLink
							className={gramaxLinkTextStyles()}
							href={"https://gram.ax/"}
							isExternal
							rel="nofollow noreferrer"
							text={t("created-in-gramax")}
						/>
					</Button>
				</div>
			)}
		</div>
	);
};

export default RightNavigation;

import { HomeFloatingPanelLayout } from "@components/HomePage/AgentChat/HomeFloatingPanelLayout";
import { breakpointClassNames } from "@components/HomePage/Components/breakpointClassNames";
import { HomeLayoutEditBarSlotContext } from "@components/HomePage/HomeLayoutEditBarSlot";
import { HomeScrollContext, useHomeScrollOwner } from "@components/HomePage/scroll/useHomeScroll";
import { useHomeTitlebarOffset } from "@components/HomePage/useHomeTitlebarOffset";
import { useBreakpoint } from "@core-ui/hooks/useBreakpoint";
import t from "@ext/localization/locale/translate";
import { LegacyScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import type React from "react";
import { useMemo, useState } from "react";

const homePageWrapperClassName = [
	"bg-primary-bg flex flex-col h-full overflow-auto font-[Roboto,sans-serif]",
	"[&_.shadow-scroll>div]:flex [&_.shadow-scroll>div]:flex-col [&>div:has(.scroll-area)]:h-full",
	"[&_.groups]:mt-[1.8rem] [&_:is(.groups,.top-menu,.bottom-info,.home-alert)]:w-full [&_:is(.groups,.top-menu,.bottom-info,.home-alert)]:mx-auto",
	"[&_[data-catalog-card]]:w-full [&_[data-folder]]:w-full",
].join(" ");

export const HomePageWrapper = ({ children }: { children: React.ReactNode }) => {
	const breakpoint = useBreakpoint();
	const { ref, scroll } = useHomeScrollOwner();
	const titlebarOffset = useHomeTitlebarOffset();
	const [editBarSlot, setEditBarSlot] = useState<HTMLElement | null>(null);
	const editBarSlotValue = useMemo(() => ({ slot: editBarSlot, setSlot: setEditBarSlot }), [editBarSlot]);
	return (
		<HomeFloatingPanelLayout>
			<div
				className={`${homePageWrapperClassName} ${breakpointClassNames[breakpoint]}`}
				style={{ "--home-titlebar-offset": titlebarOffset } as React.CSSProperties}
			>
				<LegacyScrollShadowContainer
					className="flex flex-col shadow-scroll h-full"
					contentProps={{ role: "region", "aria-label": t("home") }}
					ref={ref}
					shadowTopClassName="top-shadow"
				>
					<HomeLayoutEditBarSlotContext.Provider value={editBarSlotValue}>
						<HomeScrollContext.Provider value={scroll}>{children}</HomeScrollContext.Provider>
					</HomeLayoutEditBarSlotContext.Provider>
				</LegacyScrollShadowContainer>
			</div>
		</HomeFloatingPanelLayout>
	);
};

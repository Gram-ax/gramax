import { AgentChatButton } from "@components/Layouts/CatalogLayout/RightNavigation/AgentChatButton";
import { useSideZoneMaxWidth } from "@components/Layouts/CatalogLayout/useSideZoneMaxWidth";
import { useIsEditorApp } from "@core-ui/hooks/useIsEditorApp";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import AgentChatService from "@ext/agent/components/AgentChatService";
import { AgentChatPanel } from "@ext/agent/components/panel/AgentChatPanel";
import { AgentSkillsPanel } from "@ext/agent/components/skills/panel/AgentSkillsPanel";
import { useToolsEnabled } from "@ext/workspaceTools/components";
import { FloatingPanelLayout } from "@ui-kit/FloatingPanel";
import type { ReactNode } from "react";
import { VIEWPORT_PADDING } from "../../../ui-kit/lib/floating";

export const HomeFloatingPanelLayout = ({ children }: { children: ReactNode }) => {
	const isEditorApp = useIsEditorApp();
	const { isDocportal } = usePlatform();
	const toolsEnabled = useToolsEnabled();
	const { maxWidth: sideZoneMaxWidth, resizeBoundaryRef } = useSideZoneMaxWidth();
	if (!isEditorApp && !isDocportal) return <>{children}</>;

	return (
		<FloatingPanelLayout rightDockedZoneMaxWidth={sideZoneMaxWidth}>
			{children}
			<AgentChatService.Init />
			<AgentChatPanel />
			{isEditorApp && toolsEnabled && <AgentSkillsPanel workspaceOnly />}
			<div className="fixed bottom-4 right-4 z-[var(--z-index-toolbar)]">
				<AgentChatButton autoOpen={false} />
			</div>
			<div
				aria-hidden
				className="pointer-events-none absolute inset-y-0 right-0"
				data-side-zone-resize-boundary
				ref={resizeBoundaryRef}
				style={{ left: VIEWPORT_PADDING }}
			/>
		</FloatingPanelLayout>
	);
};

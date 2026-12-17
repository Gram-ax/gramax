/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock marker */

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { HomeFloatingPanelLayout } from "./HomeFloatingPanelLayout";

let mockIsEditorApp = true;
let mockToolsEnabled = true;

jest.mock("@core-ui/hooks/useIsEditorApp", () => ({ useIsEditorApp: () => mockIsEditorApp }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: false }) }));
jest.mock("@components/Layouts/CatalogLayout/useSideZoneMaxWidth", () => ({
	useSideZoneMaxWidth: () => ({ maxWidth: 900, resizeBoundaryRef: () => undefined }),
}));
jest.mock("@ext/agent/components/AgentChatService", () => ({
	__esModule: true,
	default: { Init: () => null },
}));
jest.mock("@ext/agent/components/panel/AgentChatPanel", () => ({ AgentChatPanel: () => null }));
jest.mock("@ext/agent/components/skills/panel/AgentSkillsPanel", () => ({
	AgentSkillsPanel: ({ workspaceOnly }: { workspaceOnly?: boolean }) => (
		<div data-testid="agent-skills-panel" data-workspace-only={String(!!workspaceOnly)} />
	),
}));
jest.mock("@ext/workspaceTools/components", () => ({
	useToolsEnabled: () => mockToolsEnabled,
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/AgentChatButton", () => ({
	AgentChatButton: () => null,
}));
jest.mock("@ui-kit/FloatingPanel", () => ({
	FloatingPanelLayout: ({
		children,
		rightDockedZoneMaxWidth,
	}: {
		children: ReactNode;
		rightDockedZoneMaxWidth: number;
	}) => (
		<div data-testid="floating-panel-layout" data-zone-max-width={rightDockedZoneMaxWidth}>
			{children}
		</div>
	),
}));

describe("HomeFloatingPanelLayout", () => {
	beforeEach(() => {
		mockIsEditorApp = true;
		mockToolsEnabled = true;
	});

	it("limits panel resizing to the available home viewport width", () => {
		render(<HomeFloatingPanelLayout>Home</HomeFloatingPanelLayout>);

		expect(screen.getByTestId("floating-panel-layout").getAttribute("data-zone-max-width")).toBe("900");
		expect(document.querySelector<HTMLElement>("[data-side-zone-resize-boundary]")?.style.left).toBe("8px");
	});

	it("mounts the workspace-only skills panel when workspace tools are enabled in the editor", () => {
		render(<HomeFloatingPanelLayout>Home</HomeFloatingPanelLayout>);

		expect(screen.getByTestId("agent-skills-panel").getAttribute("data-workspace-only")).toBe("true");
	});

	it("does not mount the skills panel when workspace tools are disabled", () => {
		mockToolsEnabled = false;
		render(<HomeFloatingPanelLayout>Home</HomeFloatingPanelLayout>);

		expect(screen.queryByTestId("agent-skills-panel")).toBeNull();
	});
});

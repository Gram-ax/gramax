import Permission from "@ext/security/logic/Permission/Permission";
import {
	configureWorkspacePermission,
	editCatalogContentPermission,
	editWorkspaceToolsPermission,
} from "@ext/security/logic/Permission/Permissions";
import StrictPermissionMap from "@ext/security/logic/PermissionMap/StrictPermissionMap";
import User from "@ext/security/logic/User/User";
import type { Workspace } from "@ext/workspace/Workspace";
import { canReloadTools } from "../logic/serverApi";
import ToolsRuntime from "../logic/ToolsRuntime";
import { parseToolsRepository } from "../logic/toolsRepository";

const WORKSPACE = "/can-edit-tools";
const TOOLS = "workspace-tools";

const workspaceWithTools = (withRepository = true) => {
	const workspace = { path: () => WORKSPACE } as unknown as Workspace;
	ToolsRuntime.of(workspace).repository = withRepository ? parseToolsRepository(`gramax-test/${TOOLS}`) : null;
	return workspace;
};

const user = (workspacePermission: Permission, toolsCatalogPermission = new Permission([])) =>
	new User(
		true,
		{ name: "Portal user", id: "portal-user", mail: "portal-user@test.test" },
		undefined,
		new StrictPermissionMap({ [WORKSPACE]: workspacePermission }),
		new StrictPermissionMap({ [TOOLS]: toolsCatalogPermission }),
	);

describe("canReloadTools", () => {
	it("lets a workspace administrator reload the tools", () => {
		expect(canReloadTools(workspaceWithTools(), user(configureWorkspacePermission))).toBe(true);
	});

	it("refuses someone who can edit workspace tools without administrator rights", () => {
		expect(canReloadTools(workspaceWithTools(), user(editWorkspaceToolsPermission))).toBe(false);
	});

	it("refuses someone who can edit the tools catalog but not configure the workspace", () => {
		expect(canReloadTools(workspaceWithTools(), user(new Permission([]), editCatalogContentPermission))).toBe(
			false,
		);
	});

	it("refuses everyone in a workspace without tools", () => {
		expect(canReloadTools(workspaceWithTools(false), user(configureWorkspacePermission))).toBe(false);
	});
});

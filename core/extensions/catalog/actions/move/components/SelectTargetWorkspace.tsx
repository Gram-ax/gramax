import WorkspaceService from "@core-ui/ContextServices/Workspace";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";

interface SelectTargetWorkspace {
	onClick: (workspace: ClientWorkspaceConfig) => void;
	excludeCurrent?: boolean;
}

const SelectTargetWorkspace = ({ onClick: onSelect, excludeCurrent = true }: SelectTargetWorkspace) => {
	const currentWorkspace = WorkspaceService.current();
	const allWorkspaces = WorkspaceService.workspaces().filter((w) => !w.enterprise?.gesUrl);

	const workspaces =
		excludeCurrent && currentWorkspace
			? allWorkspaces.filter((w) => w.path !== currentWorkspace.path)
			: allWorkspaces;

	return (
		<>
			{workspaces.map((workspace) => (
				<DropdownMenuItem
					key={workspace.path}
					onClick={(ev) => {
						ev.stopPropagation();
						onSelect(workspace);
					}}
				>
					<Icon icon={workspace.icon || "layers"} />
					{workspace.name}
				</DropdownMenuItem>
			))}
		</>
	);
};

export default SelectTargetWorkspace;

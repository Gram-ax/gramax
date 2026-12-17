import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import FragmentUsages from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentUsages";
import { useCloseCustomArticleView } from "@ext/materialUsages/logic/useCloseCustomArticleView";
import type { MaterialIdentity } from "@ext/serach/Searcher";
import { IconButton } from "@ui-kit/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { PanelListItem, PanelListItemActionsTrigger } from "@ui-kit/FloatingPanel";
import { Icon } from "@ui-kit/Icon";
import type { ToolsTreeNode } from "../../model/types";
import { ToolExpander } from "../tree/ToolExpander";

type WorkspaceToolsTreeRowProps = {
	item: ToolsTreeNode;
	depth: number;
	expanded: boolean | null;
	gutter: boolean;
	onToggle: () => void;
	onOpen: () => void;
};

export const WorkspaceToolsTreeRow = ({
	item,
	depth,
	expanded,
	gutter,
	onToggle,
	onOpen,
}: WorkspaceToolsTreeRowProps) => (
	<PanelListItem
		actions={item.material && <MaterialActions id={item.id} material={item.material} />}
		data-testid={`workspace-tools-row-${item.id}`}
		depth={depth}
		description={item.children.length ? undefined : item.description || t("workspace-tools.no-content")}
		leading={
			expanded === null ? (
				gutter && <ToolExpander expanded={null} />
			) : (
				<FolderToggle expanded={expanded} onToggle={onToggle} />
			)
		}
		onOpen={onOpen}
		openTestId={`workspace-tools-node-${item.id}`}
		title={item.title || t("workspace-tools.untitled")}
	/>
);

const MaterialActions = ({ id, material }: { id: string; material: MaterialIdentity }) => {
	const apiUrlCreator = useApiUrlCreator();
	const closeCustomArticleView = useCloseCustomArticleView();
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<PanelListItemActionsTrigger aria-label={t("actions")} />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				<FragmentUsages
					coverage={{ type: "workspace" }}
					isSubmenu
					material={material}
					onSelect={closeCustomArticleView}
					selectionReference={{
						kind: material.kind,
						id,
						scope: "workspace",
						lookedUpIn: apiUrlCreator.catalogName,
					}}
					trigger={
						<>
							<Icon icon="file-symlink" />
							{t("view-usage")}
						</>
					}
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

const FolderToggle = ({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) => (
	<IconButton
		aria-expanded={expanded}
		aria-label={t(expanded ? "collapse" : "expand")}
		className="size-4 p-0 transition-colors"
		icon={expanded ? "chevron-down" : "chevron-right"}
		iconClassName="size-4"
		onClick={onToggle}
		type="button"
		variant="text"
	/>
);

import Date from "@components/Atoms/Date";
import { cn } from "@core-ui/utils/cn";
import BranchMenu from "@ext/git/actions/Branch/components/BranchMenu";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { MenuItem, MenuItemIconButton } from "@ui-kit/MenuItem";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

type BranchRowProps = {
	branch: GitBranchData;
	author: string;
	currentBranchName: string;
	isCurrent?: boolean;
	isSwitching?: boolean;
	isDisabled?: boolean;
	showMenu?: boolean;
	onSelect?: () => void;
	onRefresh: () => void;
	onMergeRequestCreate?: () => void;
};

export const BranchRow = ({
	branch,
	author,
	currentBranchName,
	isCurrent,
	isSwitching,
	isDisabled,
	showMenu,
	onSelect,
	onRefresh,
	onMergeRequestCreate,
}: BranchRowProps) => (
	<MenuItem
		aria-busy={isSwitching || undefined}
		className={cn(
			"group/branch w-full min-w-0 items-center gap-1 bg-transparent rounded-lg py-2 pl-3 pr-2",
			"hover:bg-secondary-bg-hover data-[active=true]:bg-primary-bg-hover data-[active=true]:hover:bg-primary-bg-hover",
		)}
		data-active={isCurrent}
		data-branch-name={branch.name}
		data-testid="branch-row"
		onClick={isCurrent || isDisabled ? undefined : onSelect}
	>
		<div className="flex min-w-0 flex-1 flex-col">
			<div className="flex min-w-0 items-center gap-2">
				<TextOverflowTooltip className="min-w-0 font-medium text-xs">{branch.name}</TextOverflowTooltip>
				{!branch.remoteName && (
					<Tooltip>
						<TooltipTrigger asChild>
							<span className="flex shrink-0">
								<Icon className="h-3.5 w-3.5 text-muted" icon="cloud-off" />
							</span>
						</TooltipTrigger>
						<TooltipContent>{t("local")}</TooltipContent>
					</Tooltip>
				)}
				{branch.mergeRequest && (
					<Tooltip>
						<TooltipTrigger asChild>
							<Badge className="h-4 shrink-0 px-1.5" size="sm" status="warning">
								{t("git.merge-requests.branch-tab-badge")}
							</Badge>
						</TooltipTrigger>
						<TooltipContent>{t("git.merge-requests.branch-tab-tooltip")}</TooltipContent>
					</Tooltip>
				)}
			</div>
			<span className="flex min-w-0 items-center gap-2 text-muted text-xs font-normal">
				{author && <TextOverflowTooltip className="min-w-0">{author}</TextOverflowTooltip>}
				<Date className="shrink-0" date={branch.lastCommitModify} />
			</span>
		</div>
		<div className="flex size-8 shrink-0 items-center justify-center">
			{isSwitching ? (
				<Loader aria-label={t("loading")} className="p-0" role="status" size="sm" />
			) : (
				!isCurrent &&
				showMenu &&
				!isDisabled && (
					<div onClick={(event) => event.stopPropagation()}>
						<BranchMenu
							branchName={branch.name}
							currentBranchName={currentBranchName}
							onMergeRequestCreate={onMergeRequestCreate}
							refreshList={onRefresh}
							trigger={
								<MenuItemIconButton
									aria-label={`${t("git.branch.actions")}: ${branch.name}`}
									className="size-8 lg:size-8 opacity-0 transition-opacity motion-reduce:transition-none group-hover/branch:opacity-100 group-focus-within/branch:opacity-100 data-[state=open]:opacity-100"
									icon="ellipsis"
								/>
							}
						/>
					</div>
				)
			)}
		</div>
	</MenuItem>
);

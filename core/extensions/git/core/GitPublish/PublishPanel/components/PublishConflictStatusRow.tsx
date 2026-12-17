import t from "@ext/localization/locale/translate";
import type { BulkGitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/resolveUnresolvedGitConflicts";
import { IconButton } from "@ui-kit/Button";
import { Counter } from "@ui-kit/Counter";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

type PublishConflictStatusRowProps = {
	total: number;
	isResolving: boolean;
	onResolveAll: (resolution: BulkGitConflictResolution) => void;
};

export const PublishConflictStatusRow = ({ total, isResolving, onResolveAll }: PublishConflictStatusRowProps) => {
	const actions = t("diff.conflict.catalog.actions");

	return (
		<div className="-mx-1 flex h-9 min-w-0 items-center gap-2 px-2" data-testid="catalog-conflicts">
			<Icon className="shrink-0 text-sm text-muted" icon="git-merge" size="em" />
			<TextOverflowTooltip className="min-w-0 text-sm text-primary-fg">
				{t("diff.conflict.catalog.title")}
			</TextOverflowTooltip>
			<Tooltip showOnTouch>
				<TooltipTrigger asChild>
					<IconButton
						aria-label={t("diff.conflict.catalog.what")}
						className="h-auto shrink-0 p-0"
						icon="circle-help"
						size="sm"
						type="button"
						variant="text"
					/>
				</TooltipTrigger>
				<TooltipContent>
					<span className="whitespace-pre-line">{t("diff.conflict.catalog.description")}</span>
				</TooltipContent>
			</Tooltip>
			<span className="ml-auto flex shrink-0 items-center gap-1">
				<Counter className="rounded-full" size="sm" variant="secondary">
					{total}
				</Counter>
				<DropdownMenu>
					<Tooltip>
						<TooltipTrigger asChild>
							<DropdownMenuTrigger asChild>
								<IconButton
									aria-label={actions}
									className="shrink-0"
									disabled={isResolving}
									icon={isResolving ? "loader-circle" : "ellipsis"}
									iconClassName={isResolving ? "animate-spin" : undefined}
									size="sm"
									variant="text"
								/>
							</DropdownMenuTrigger>
						</TooltipTrigger>
						<TooltipContent>{actions}</TooltipContent>
					</Tooltip>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onSelect={() => onResolveAll("mine")}>
							{t("diff.conflict.catalog.keep-mine-all")}
						</DropdownMenuItem>
						<DropdownMenuItem onSelect={() => onResolveAll("incoming")}>
							{t("diff.conflict.catalog.take-incoming-all")}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</span>
		</div>
	);
};

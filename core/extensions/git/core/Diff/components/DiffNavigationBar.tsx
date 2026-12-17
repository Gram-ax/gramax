import Date from "@components/Atoms/Date";
import {
	GlassToolbar,
	GlassToolbarButton,
	GlassToolbarIcon,
	GlassToolbarSeparator,
	GlassToolbarText,
	GlassToolbarToggleGroup,
	GlassToolbarToggleItem,
} from "@ui-kit/GlassToolbar";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export type RevisionBarInfo =
	| {
			kind: "commit";
			oid: string;
			authorName?: string;
			timestamp?: number;
	  }
	| {
			kind: "compare";
			oldOid: string;
			newOid: string;
			oldTimestamp?: number;
			newTimestamp?: number;
	  };

export interface DiffNavigationBarNavigation {
	counter: string;
	total: number;
	hasStops: boolean;
	onlyChangesEnabled: boolean;
	counterTitle: string;
	previousLabel: string;
	nextLabel: string;
	toggleLabel: string;
	onPrevious: () => void;
	onNext: () => void;
	onToggleOnlyChanges: () => void;
}

export interface DiffNavigationBarRevision {
	info: RevisionBarInfo;
	exitLabel: string;
	onExit: () => void;
}

export interface DiffNavigationBarProps {
	ariaLabel: string;
	navigation?: DiffNavigationBarNavigation;
	revision?: DiffNavigationBarRevision;
}

const RevisionInfoContent = ({ info }: { info: RevisionBarInfo }) => {
	if (info.kind === "compare") {
		return (
			<span className="flex min-w-0 items-center gap-1.5 pl-2 pr-1 text-xs" data-qa="revision-info">
				<GlassToolbarIcon className="shrink-0 text-muted" icon="git-compare-arrows" />
				{info.oldTimestamp != null && info.newTimestamp != null ? (
					<span className="inline-flex items-center gap-1 whitespace-nowrap text-primary-fg">
						<Date date={info.oldTimestamp} short />
						<span aria-hidden className="text-muted">
							→
						</span>
						<Date date={info.newTimestamp} short />
					</span>
				) : (
					<span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-primary-fg">
						<span>{info.oldOid.slice(0, 7)}</span>
						<span aria-hidden className="text-muted">
							→
						</span>
						<span>{info.newOid.slice(0, 7)}</span>
					</span>
				)}
			</span>
		);
	}

	return (
		<span className="flex min-w-0 items-center gap-1.5 pl-2 pr-1 text-xs" data-qa="revision-info">
			<GlassToolbarIcon className="shrink-0 text-muted" icon="history" />
			{info.authorName ? (
				<TextOverflowTooltip className="min-w-0 max-w-36 font-medium text-primary-fg">
					{info.authorName}
				</TextOverflowTooltip>
			) : (
				<span className="font-mono text-primary-fg">{info.oid.slice(0, 7)}</span>
			)}
			{info.timestamp != null ? (
				<Date className="shrink-0 whitespace-nowrap text-muted" date={info.timestamp} />
			) : null}
		</span>
	);
};

export const DiffNavigationBar = ({ ariaLabel, navigation, revision }: DiffNavigationBarProps) => {
	if (!navigation && !revision) return null;

	return (
		<GlassToolbar aria-label={ariaLabel} className="mx-auto mb-1 w-fit max-w-full" data-qa="diff-navigation-panel">
			{navigation && (
				<>
					<GlassToolbarButton
						disabled={!navigation.hasStops}
						onClick={navigation.onPrevious}
						tooltipText={navigation.previousLabel}
					>
						<GlassToolbarIcon icon="arrow-up" />
					</GlassToolbarButton>
					<GlassToolbarText
						className="whitespace-nowrap px-1 font-mono text-xs tabular-nums"
						role="status"
						title={navigation.counterTitle}
					>
						{`${navigation.counter} / ${navigation.total}`}
					</GlassToolbarText>
					<GlassToolbarButton
						disabled={!navigation.hasStops}
						onClick={navigation.onNext}
						tooltipText={navigation.nextLabel}
					>
						<GlassToolbarIcon icon="arrow-down" />
					</GlassToolbarButton>
					<GlassToolbarSeparator />
					<GlassToolbarToggleGroup type="single" value={navigation.onlyChangesEnabled ? "on" : ""}>
						<GlassToolbarToggleItem
							aria-label={navigation.toggleLabel}
							onClick={navigation.onToggleOnlyChanges}
							tooltipText={navigation.toggleLabel}
							value="on"
						>
							<GlassToolbarIcon
								icon={navigation.onlyChangesEnabled ? "unfold-vertical" : "fold-vertical"}
							/>
						</GlassToolbarToggleItem>
					</GlassToolbarToggleGroup>
				</>
			)}
			{navigation && revision && <GlassToolbarSeparator />}
			{revision && (
				<>
					<RevisionInfoContent info={revision.info} />
					<GlassToolbarButton
						data-qa="exit-revision"
						onClick={revision.onExit}
						tooltipText={revision.exitLabel}
					>
						<GlassToolbarIcon icon="x" />
					</GlassToolbarButton>
				</>
			)}
		</GlassToolbar>
	);
};

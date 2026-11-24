import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { tv } from "tailwind-variants";

const GIT_CONFLICT_CLASS =
	"git-conflict relative data-[git-conflict-open=true]:bg-[hsl(var(--status-warning)/0.08)] data-[git-conflict-open=true]:outline data-[git-conflict-open=true]:outline-1 data-[git-conflict-open=true]:outline-[hsl(var(--status-warning)/0.35)] data-[git-conflict-open=true]:outline-offset-[0.2em]";

const gitConflictContentVariants = tv({
	base: "git-conflict__content",
	variants: {
		resolution: {
			incoming: "[&_[data-git-conflict-side=incoming]]:block [&_[data-git-conflict-side=mine]]:hidden",
			"incoming-mine":
				"flex flex-col gap-[1em] [&_[data-git-conflict-side]]:block [&_[data-git-conflict-side=incoming]]:-order-1",
			mine: "[&_[data-git-conflict-side=incoming]]:hidden",
			"mine-incoming": "flex flex-col gap-[1em] [&_[data-git-conflict-side]]:block",
			unresolved: "[&_[data-git-conflict-side=incoming]]:hidden",
		},
	},
});

const GitConflictComponent = ({ node }: NodeViewProps) => {
	const resolution = (node.attrs.resolution as GitConflictResolution | null) ?? "unresolved";

	return (
		<NodeViewWrapper className={GIT_CONFLICT_CLASS} data-git-conflict data-git-conflict-resolution={resolution}>
			<NodeViewContent className={gitConflictContentVariants({ resolution })} />
		</NodeViewWrapper>
	);
};

export default GitConflictComponent;

import { DiffLineContainer, type DiffLinePlacement } from "@ext/git/core/Diff/components/DiffLine/DiffLineContainer";
import { DiffLineMarker } from "@ext/git/core/Diff/components/DiffLine/DiffLineMarker";
import useConflictPopoverLayout from "@ext/git/core/Diff/components/DiffLine/useConflictPopoverLayout";
import useGlideOnReposition from "@ext/git/core/Diff/components/DiffLine/useGlideOnReposition";
import { usePointerAnchor } from "@ext/git/core/Diff/components/DiffLine/usePointerAnchor";
import GitConflictDiffLineContent from "@ext/git/core/Diff/components/GitConflictDiffLineContent";
import {
	closeConflictAt,
	openConflictAt,
	useCloseWhenLineLeaves,
	useIsConflictOpen,
} from "@ext/git/core/Diff/components/store/OpenConflictStore";
import type { ConflictDiffLine as ConflictDiffLineModel } from "@ext/git/core/Diff/logic/model/DiffLine";
import t from "@ext/localization/locale/translate";
import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useEffect, useState } from "react";

interface ConflictDiffLineProps {
	placement: DiffLinePlacement;
	diffLine: ConflictDiffLineModel;
	onResolve?: (resolution: GitConflictResolution) => void;
	onOpenChange?: (open: boolean) => void;
	className?: string;
}

export const ConflictDiffLine = ({
	className,
	placement,
	diffLine,
	onResolve,
	onOpenChange,
}: ConflictDiffLineProps) => {
	const pos = diffLine.pos.from;
	const open = useIsConflictOpen(pos);
	const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
	const anchor = usePointerAnchor(placement.height);
	const layout = useConflictPopoverLayout(open, trigger);
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	useGlideOnReposition(content, trigger);

	useEffect(() => {
		onOpenChange?.(open);
		return () => onOpenChange?.(false);
	}, [onOpenChange, open]);

	useCloseWhenLineLeaves(pos);

	const setOpen = (next: boolean) => (next ? openConflictAt(pos) : closeConflictAt(pos));
	const resolved = !!diffLine.conflict.resolution;

	return (
		<DiffLineContainer className={className} hasControl interactive placement={placement} type="conflict">
			<Popover onOpenChange={setOpen} open={open}>
				<button
					aria-expanded={open}
					aria-haspopup="dialog"
					// The stripe says which state it is in by colour alone otherwise, and the chosen side is
					// not readable from the panel either.
					aria-label={resolved ? t("diff.conflict.resolved") : t("diff.type.conflict")}
					className="relative h-[inherit] w-full"
					onClick={(event) => {
						anchor.pointAt(event);
						setOpen(!open);
					}}
					ref={setTrigger}
					type="button"
				>
					<PopoverAnchor asChild>
						<div className="pointer-events-none absolute inset-x-0" style={anchor.style} />
					</PopoverAnchor>
					<DiffLineMarker resolved={resolved} type="conflict" />
				</button>
				<ComponentVariantProvider variant="glass">
					<PopoverContent
						align="start"
						alignOffset={layout.alignOffset}
						aria-label={t("diff.type.conflict")}
						className="max-w-[var(--radix-popover-content-available-width)] p-0"
						onInteractOutside={(event) => {
							if (trigger?.contains(event.target as Node)) event.preventDefault();
						}}
						ref={setContent}
						style={{ width: layout.width || undefined }}
					>
						<GitConflictDiffLineContent
							base={diffLine.conflict.base}
							deletion={diffLine.deletion}
							incoming={diffLine.conflict.incoming}
							mine={diffLine.conflict.mine}
							onResolve={(resolution) => onResolve?.(resolution)}
							placement={diffLine.placement}
							property={diffLine.property}
							resolution={diffLine.conflict.resolution}
						/>
					</PopoverContent>
				</ComponentVariantProvider>
			</Popover>
		</DiffLineContainer>
	);
};

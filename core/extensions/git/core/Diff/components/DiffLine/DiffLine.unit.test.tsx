import ProseMirrorDiffLine from "@ext/git/core/Diff/components/ProseMirrorDiffLine";
import type { ProseMirrorDiffLine as DiffLineModel } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import { render } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

const pos = { from: 0, to: 1 };

const renderLine = (diffLine: DiffLineModel, onDiscard?: () => void) =>
	render(
		<TooltipProvider>
			<ProseMirrorDiffLine
				articlePath="article"
				diffLine={diffLine}
				height={20}
				left={0}
				oldScope={null}
				onDiscard={onDiscard}
				top={0}
			/>
		</TooltipProvider>,
	).container;

// Custom article styles target `.diff-line` and `.diff-line-<type>`; renaming them breaks user themes.
describe("diff line class names", () => {
	it.each([
		["added without rollback", { type: "added", pos } as DiffLineModel, undefined],
		["added with rollback", { type: "added", pos } as DiffLineModel, () => {}],
		["modified without previous version", { type: "modified", pos, oldPos: pos } as DiffLineModel, undefined],
		["breadcrumb", { type: "breadcrumb", pos, diff: { hunks: [] } } as DiffLineModel, undefined],
	])("keeps .diff-line on %s", (_, diffLine, onDiscard) => {
		const line = renderLine(diffLine, onDiscard).querySelector(".diff-line");
		expect(line).not.toBeNull();
		expect(line?.classList.contains(`diff-line-${diffLine.type}`)).toBe(true);
	});
});

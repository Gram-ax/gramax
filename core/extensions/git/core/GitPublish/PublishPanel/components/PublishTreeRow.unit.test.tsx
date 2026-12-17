import type { DiffTreeItem } from "@ext/git/core/Diff/components/Changes/diffTreeItems";
import type { DiffFlattenTreeItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ComponentProps } from "react";
import { PublishTreeRow } from "./PublishTreeRow";

const entry = {
	filepath: { new: "article.md", old: "article.md" },
	hasChilds: false,
	indent: 0,
	isChanged: true,
	logicpath: "article",
	name: "Article",
	overview: { added: 1, isLfs: false, removed: 1, size: 42, status: FileStatus.conflict },
	pathname: "/workspace/catalog/article",
	resources: [],
	type: "item",
} satisfies DiffFlattenTreeItem;

const item = {
	accentColor: "hsl(var(--status-warning))",
	entry,
	id: "article.md",
	title: "Article",
	variant: "item",
} satisfies DiffTreeItem;

describe("PublishTreeRow", () => {
	test("marks an unresolved conflict without colouring the row", () => {
		render(
			<TooltipProvider>
				<PublishTreeRow
					canDiscard={false}
					depth={0}
					isActive={false}
					isSelected={() => false}
					item={item}
					onDiscard={jest.fn()}
					onOpen={jest.fn()}
					onSelect={jest.fn()}
				/>
			</TooltipProvider>,
		);

		expect(screen.getByTestId("tree-indicator-bar").dataset.status).toBe("warning");
		// The mark, not the colour of the row: a panel full of conflicts would otherwise read as a wall
		// of orange, and the article is named by the same icon the left navigation puts on it.
		expect(screen.getByRole("img", { name: "Article has unresolved conflicts" })).not.toBeNull();
		expect(screen.getByText("Article").closest("[data-depth]")?.className).not.toContain("text-status-warning-fg");
	});

	test("keeps an open discard confirmation while the list refreshes under it", async () => {
		const onDiscard = jest.fn(async () => {});
		const row = (props: Partial<ComponentProps<typeof PublishTreeRow>>) => (
			<TooltipProvider>
				<PublishTreeRow
					canDiscard
					depth={0}
					isActive={false}
					isSelected={() => false}
					item={{ ...item, entry: { ...entry, overview: { ...entry.overview, status: FileStatus.new } } }}
					onDiscard={onDiscard}
					onOpen={jest.fn()}
					onSelect={jest.fn()}
					{...props}
				/>
			</TooltipProvider>
		);
		const { rerender } = render(row({}));

		fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
		const confirm = await screen.findByRole("alertdialog");
		// The panel reloads its list after any change in the catalog and takes the discard buttons away
		// meanwhile; a confirmation already open is the reader's answer in progress, not a new action.
		rerender(row({ canDiscard: false }));
		expect(confirm.isConnected).toBe(true);

		await act(async () => fireEvent.click(within(confirm).getByRole("button", { name: /^Discard/ })));
		expect(onDiscard).toHaveBeenCalledWith(expect.objectContaining({ filepath: entry.filepath }));
	});

	test("puts the discard action at the row's right end, as the select-all row has it", () => {
		render(
			<TooltipProvider>
				<PublishTreeRow
					canDiscard
					depth={0}
					isActive={false}
					isSelected={() => false}
					item={{
						...item,
						entry: { ...entry, overview: { ...entry.overview, isLfs: true, status: FileStatus.new } },
					}}
					onDiscard={jest.fn()}
					onOpen={jest.fn()}
					onSelect={jest.fn()}
				/>
			</TooltipProvider>,
		);

		const size = screen.getByText(/42/);
		const discard = screen.getByRole("button", { name: "Discard changes" });
		expect(size.compareDocumentPosition(discard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});
});

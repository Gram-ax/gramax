import DateUtils from "@core-ui/utils/dateUtils";
import { DIFF_PREVIEW_CLASS } from "@ext/git/core/Diff/components/diffPreviewClass";
import GitConflictDiffLineContent from "@ext/git/core/Diff/components/GitConflictDiffLineContent";
import type { GitConflictSideData } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

const side = (kind: "mine" | "base" | "incoming", text: string): GitConflictSideData => ({
	author: kind === "incoming" ? "Ekaterina Pavlova" : null,
	content: [
		{
			type: "paragraph",
			content: [{ type: "text", text, marks: [{ type: "comment", attrs: { id: "comment-1" } }] }],
		},
	],
	date: kind === "incoming" ? "2026-09-14T12:00:00.000Z" : null,
	kind,
	label: kind === "incoming" ? "topic" : "HEAD",
	raw: text,
});

const repositorySection = (container: HTMLElement) => container.querySelector("section");

const emptyBase = (): GitConflictSideData => ({ ...side("base", ""), content: [] });

describe("GitConflictDiffLineContent", () => {
	test("renders the incoming side alone, with the article comments its content carries", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Incoming version")}
					mine={side("mine", "Mine version")}
					onResolve={jest.fn()}
				/>
			</TooltipProvider>,
		);

		await waitFor(() => expect(container.textContent).toContain("Incoming version"));
		expect(container.querySelectorAll("section")).toHaveLength(1);
	});

	// The gutter markers aim at an article's left margin; a popover has none, so they land on the text.
	test("leaves the gutter markers of deleted blocks out of the preview", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Incoming version")}
					mine={side("mine", "Mine version")}
					onResolve={jest.fn()}
				/>
			</TooltipProvider>,
		);

		await waitFor(() => expect(container.textContent).toContain("Incoming version"));
		expect(container.querySelectorAll(`.${DIFF_PREVIEW_CLASS}`)).toHaveLength(1);
	});

	test("names the conflict by what happened and the version by whoever made it", async () => {
		const onResolve = jest.fn();
		render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Incoming version")}
					mine={side("mine", "Mine version")}
					onResolve={onResolve}
				/>
			</TooltipProvider>,
		);

		expect(await screen.findByRole("heading", { name: "Conflict: you both changed this block" })).not.toBeNull();
		expect(screen.getByText(DateUtils.getRelativeDateTime("2026-09-14T12:00:00.000Z"))).not.toBeNull();

		fireEvent.click(screen.getByRole("radio", { name: /Ekaterina Pavlova/ }));
		fireEvent.click(screen.getByRole("radio", { name: "Mine" }));

		expect(onResolve).toHaveBeenNthCalledWith(1, "incoming");
		expect(onResolve).toHaveBeenNthCalledWith(2, "mine");
	});

	test("marks the version already chosen", async () => {
		render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Incoming version")}
					mine={side("mine", "Mine version")}
					onResolve={jest.fn()}
					resolution="incoming"
				/>
			</TooltipProvider>,
		);

		expect((await screen.findByRole("radio", { name: /Ekaterina Pavlova/ })).getAttribute("aria-checked")).toBe(
			"true",
		);
		expect(screen.getByRole("radio", { name: "Mine" }).getAttribute("aria-checked")).toBe("false");
	});

	test("offers keeping both only when both sides added a block", async () => {
		const onResolve = jest.fn();
		const { rerender } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Incoming version")}
					mine={side("mine", "Mine version")}
					onResolve={onResolve}
				/>
			</TooltipProvider>,
		);
		expect(screen.queryByRole("radio", { name: "Both" })).toBeNull();

		rerender(
			<TooltipProvider>
				<GitConflictDiffLineContent
					base={emptyBase()}
					incoming={side("incoming", "Incoming version")}
					mine={side("mine", "Mine version")}
					onResolve={onResolve}
				/>
			</TooltipProvider>,
		);

		expect(await screen.findByRole("heading", { name: "Conflict: you both added a new block" })).not.toBeNull();
		fireEvent.click(screen.getByRole("radio", { name: "Both" }));
		expect(onResolve).toHaveBeenCalledWith("mine-incoming");
	});

	// Against the article as it stands, not against the common ancestor: the decision is whether to
	// let the incoming side replace what the reader is looking at.
	test("shows what the repository puts in place of the text now in the article", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "The release ships on Monday")}
					mine={side("mine", "The release ships on Friday")}
					onResolve={jest.fn()}
				/>
			</TooltipProvider>,
		);

		const repository = repositorySection(container);
		await waitFor(() => expect(repository.querySelector("[class*='diff-']")).not.toBeNull());
		expect(repository.textContent).toContain("Monday");
		expect(repository.querySelector("[class*='deleted']").textContent).toContain("Friday");
	});

	test("shows text the repository only removed", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "The release ships on Friday")}
					mine={side("mine", "The release ships on Friday at noon")}
					onResolve={jest.fn()}
				/>
			</TooltipProvider>,
		);

		const repository = repositorySection(container);
		await waitFor(() => expect(repository.querySelector("[class*='deleted']")).not.toBeNull());
		expect(repository.querySelector("[class*='deleted']").textContent).toContain("at noon");
	});

	test("marks what is new even when the repository rewrote the paragraph outright", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Each area has an owner who checks its navigation monthly.")}
					mine={side("mine", "Article owners review their sections before every release.")}
					onResolve={jest.fn()}
				/>
			</TooltipProvider>,
		);

		const repository = repositorySection(container);
		await waitFor(() => expect(repository.querySelector("[class*='diff-']")).not.toBeNull());
		expect(repository.textContent).toContain("Each area has an owner who checks its navigation monthly.");
		// Marked as arriving, not merely present: `.diff-preview` is where that mark gets its colour,
		// because in an article a block that arrived is just the article's own text.
		// Marked as what arrives, not merely present: unmarked, the new text read as plain prose beside
		// the struck-out old one, which is the one thing the popover has to show.
		expect(repository.querySelector(".diff-inline-replaced")?.textContent).toContain("Each area has an owner");
	});

	test("says the article is the one the repository deleted", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					deletion="incoming"
					incoming={{ ...side("incoming", ""), absent: true, content: [] }}
					mine={side("mine", "Retiring an article")}
					onResolve={jest.fn()}
				/>
			</TooltipProvider>,
		);

		await waitFor(() => expect(container.textContent).toContain("Retiring an article"));
		expect(
			screen.getByRole("heading", { name: "Conflict: you changed the article, the other version deleted it" }),
		).not.toBeNull();
	});

	// Nothing arrived, so the reader's own article is the whole of what the conflict has to show.
	test("falls back to the article when the repository only says the value is gone", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={{ ...side("incoming", "Removed in the repository"), absent: true }}
					mine={side("mine", "Working with catalogs")}
					onResolve={jest.fn()}
					property="title"
				/>
			</TooltipProvider>,
		);

		await waitFor(() => expect(container.textContent).toContain("Working with catalogs"));
		expect(container.querySelector(`[class*='diff-']:not(.${DIFF_PREVIEW_CLASS})`)).toBeNull();
	});

	test("shows the repository title when the reader removed theirs", async () => {
		const { container } = render(
			<TooltipProvider>
				<GitConflictDiffLineContent
					incoming={side("incoming", "Stored title")}
					mine={{ ...side("mine", "Removed here"), absent: true }}
					onResolve={jest.fn()}
					property="title"
				/>
			</TooltipProvider>,
		);

		await waitFor(() => expect(container.textContent).toContain("Stored title"));
		expect(screen.getByRole("heading", { name: "Conflict: you both changed the title" })).not.toBeNull();
	});
});

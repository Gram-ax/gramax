import type { CommentsReportItem } from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import t from "@ext/localization/locale/translate";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { createCommentsColumns } from "./commentsColumns";

const row: CommentsReportItem = {
	id: "7",
	catalog: "docs",
	catalogTitle: "Вклады",
	article: "deposits/income",
	title: "Income",
	titlePath: ["Основная линейка"],
	portalUrl: null,
	author: "Maria Ivanova",
	mail: "maria@bank.ru",
	text: "Where do I open it?",
	deleted: false,
	replies: 3,
	lastAt: new Date(Date.now() - 60_000).toISOString(),
	processed: false,
	processedAt: null,
	processedBy: null,
};

const cellOf = (id: string, shown: CommentsReportItem = row) => {
	const column = createCommentsColumns().find(
		(candidate) => candidate.id === id || ("accessorKey" in candidate && candidate.accessorKey === id),
	);
	if (!column) throw new Error(`no column ${id}`);
	return (column.cell as (ctx: unknown) => ReactNode)({ row: { original: shown } });
};
const show = (node: ReactNode) => render(<TooltipProvider>{node}</TooltipProvider>);

describe("comments report columns", () => {
	test("show the article by its title under the catalog title and the section titles, never by its keys", () => {
		const { container } = show(cellOf("title"));

		expect(screen.getByText("Income")).toBeTruthy();
		expect(screen.getByText("Вклады › Основная линейка")).toBeTruthy();
		expect(container.textContent).not.toMatch(/docs|deposits/);
	});

	test("give the number of replies instead of the replies themselves", () => {
		const { container } = show(cellOf("replies"));

		expect(container.textContent).toBe("3");
	});

	test("say a main comment was deleted and name no author for it", () => {
		const deleted = { ...row, deleted: true, text: "" };
		const { container } = show(
			<>
				{cellOf("author", deleted)}
				{cellOf("text", deleted)}
			</>,
		);

		expect(container.textContent).toBe(t("article.feedback.comments.deleted"));
	});
});

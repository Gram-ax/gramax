import type { RatingsReportItem } from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import t from "@ext/localization/locale/translate";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { createRatingsColumns } from "./ratingsColumns";

const vote: RatingsReportItem = {
	id: "3",
	catalog: "docs",
	catalogTitle: "Вклады",
	article: "deposits/income",
	title: "Income",
	titlePath: ["Основная линейка", "Доходные"],
	portalUrl: null,
	author: "Maria Ivanova",
	mail: "maria@bank.ru",
	kind: "scale",
	value: 2,
	reason: "Нет ставок",
	at: new Date(Date.now() - 9 * 60_000).toISOString(),
	processed: false,
	processedAt: null,
	processedBy: null,
};

const show = (id: string, row: RatingsReportItem = vote) => {
	const column = createRatingsColumns().find((candidate) => candidate.id === id);
	if (!column) throw new Error(`no column ${id}`);
	return render(
		<TooltipProvider>{(column.cell as (ctx: unknown) => ReactNode)({ row: { original: row } })}</TooltipProvider>,
	);
};

describe("ratings report columns", () => {
	test("are one vote a row of fixed widths: the article, the reader, the mark, the explanation and the date", () => {
		const columns = createRatingsColumns();

		expect(columns.map((column) => column.id)).toEqual(["title", "author", "mark", "reason", "date"]);
		expect(columns.every((column) => (column.size ?? 0) > 0)).toBe(true);
	});

	test("show the article by its title under the catalog title and the section titles, never by its keys", () => {
		const { container } = show("title");

		expect(screen.getByText("Income")).toBeTruthy();
		expect(screen.getByText("Вклады › Основная линейка › Доходные")).toBeTruthy();
		expect(container.textContent).not.toMatch(/docs|deposits/);
	});

	test("show a mark of the scale as the star and its number, and a mark of a yes-no as its answer", () => {
		expect(show("mark").container.textContent).toBe("2");
		expect(show("mark").container.querySelector(".lucide-star")).not.toBeNull();

		const { container } = show("mark", { ...vote, kind: "yes-no", value: 0 });
		expect(container.textContent).toBe(t("article.feedback.rating.no"));
	});

	test("show the explanation, and nothing for a vote without one", () => {
		expect(show("reason").container.textContent).toBe("Нет ставок");
		expect(show("reason", { ...vote, reason: null }).container.textContent).toBe("");
	});

	test("name the reader by the full name alone and fall back to the mail when the name is empty", () => {
		expect(show("author").container.textContent).toBe("Maria Ivanova");
		expect(show("author", { ...vote, author: "" }).container.textContent).toBe("maria@bank.ru");
	});
});

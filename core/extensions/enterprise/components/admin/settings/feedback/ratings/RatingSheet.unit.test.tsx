import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import type { RatingsReportItem } from "../reportTypes";
import { RatingSheet } from "./RatingSheet";

jest.mock("@ext/enterprise/components/admin/ui-kit/SheetComponent", () => ({
	SheetComponent: ({ title, confirmButton }: { title: ReactNode; confirmButton?: ReactNode }) => (
		<div>
			<h3>{title}</h3>
			{confirmButton}
		</div>
	),
}));

const VOTE: RatingsReportItem = {
	id: "5",
	catalog: "vklady",
	catalogTitle: "Вклады",
	article: "dokhodnyy",
	title: "Доходный",
	titlePath: [],
	portalUrl: null,
	author: "Мария Иванова",
	mail: "maria@bank.ru",
	kind: "yes-no",
	value: 0,
	reason: null,
	at: "2026-11-09T10:00:00.000Z",
	processed: false,
	processedAt: null,
	processedBy: null,
};

describe("rating panel of the ratings report", () => {
	test("asks to delete the rating by name and says what deleting it does", async () => {
		render(
			<TooltipProvider>
				<RatingSheet
					onChange={jest.fn()}
					onClose={jest.fn()}
					onDelete={jest.fn()}
					onMark={jest.fn()}
					row={VOTE}
				/>
			</TooltipProvider>,
		);

		fireEvent.click(screen.getByRole("button", { name: t("delete") }));

		const confirm = await screen.findByRole("alertdialog", {
			name: t("enterprise.admin.feedback.report.ratings.delete-title"),
		});
		expect(confirm.textContent).toContain(t("enterprise.admin.feedback.report.ratings.delete-body"));
	});
});

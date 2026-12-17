import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ReportUser } from "./ReportUser";

const renderUser = (name: string, mail: string) =>
	render(
		<TooltipProvider>
			<ReportUser mail={mail} name={name} />
		</TooltipProvider>,
	);

describe("ReportUser", () => {
	test("renders only full name at rest and reveals only mail in tooltip when name fits", async () => {
		const { container } = renderUser("Мария Иванова", "maria@bank.ru");

		expect(container.textContent).toBe("Мария Иванова");
		expect(screen.queryByText("maria@bank.ru")).toBeNull();

		const trigger = screen.getByText("Мария Иванова");
		fireEvent.pointerMove(trigger);

		const tooltip = await screen.findByRole("tooltip", {}, { timeout: 3000 });
		expect(tooltip.textContent).toBe("maria@bank.ru");
	});

	test("reveals full name and mail in tooltip when name is clipped", async () => {
		renderUser("Константинопольский Александр Владимирович", "a.konst@bank.ru");

		const trigger = screen.getByText("Константинопольский Александр Владимирович");
		Object.defineProperty(trigger, "scrollWidth", { configurable: true, value: 320 });
		Object.defineProperty(trigger, "clientWidth", { configurable: true, value: 140 });
		fireEvent.pointerMove(trigger);

		const tooltip = await screen.findByRole("tooltip", {}, { timeout: 3000 });
		expect(tooltip.textContent).toContain("Константинопольский Александр Владимирович");
		expect(tooltip.textContent).toContain("a.konst@bank.ru");
	});

	test("falls back to mail when name is empty or whitespace", () => {
		expect(renderUser("", "maria@bank.ru").container.textContent).toBe("maria@bank.ru");
		expect(renderUser("   ", "maria@bank.ru").container.textContent).toBe("maria@bank.ru");
	});

	test("renders name when mail is empty", () => {
		expect(renderUser("Мария Иванова", "").container.textContent).toBe("Мария Иванова");
	});

	test("treats name equal to mail as email-only fallback without tooltip duplication", () => {
		const { container } = renderUser("Maria@Bank.ru", "maria@bank.ru");

		expect(container.textContent).toBe("maria@bank.ru");
		fireEvent.pointerMove(screen.getByText("maria@bank.ru"));
		expect(screen.queryByRole("tooltip")).toBeNull();
	});
});

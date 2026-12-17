import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { PersonLabel } from "./PersonLabel";

const renderLabel = (props: { name?: string; mail: string }) =>
	render(
		<TooltipProvider>
			<PersonLabel {...props} />
		</TooltipProvider>,
	);

describe("PersonLabel", () => {
	test("renders full name and muted email side by side with name taking priority", () => {
		renderLabel({ name: "Анна Сергеева", mail: "demo-history-author-0@demo.test" });

		const nameEl = screen.getByText("Анна Сергеева");
		const mailEl = screen.getByText("demo-history-author-0@demo.test");

		expect(nameEl.className).toContain("shrink");
		expect(mailEl.className).toContain("grow");
		expect(mailEl.className).toContain("basis-1/3");
	});

	test("renders only email when name is empty or matches email case-insensitively", () => {
		const empty = renderLabel({ name: "", mail: "reader@company.ru" });
		expect(empty.container.textContent).toBe("reader@company.ru");

		const equal = renderLabel({ name: "READER@company.ru", mail: "reader@company.ru" });
		expect(equal.container.textContent).toBe("reader@company.ru");
	});
});

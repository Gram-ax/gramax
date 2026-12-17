import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { BranchDropdownSelect } from "./BranchDropdownSelect";

jest.mock("@components/Atoms/Date", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ date }: { date: string }) => <span>{date}</span>,
}));

const OPTIONS = [
	{ name: "master", author: "Alice", date: "2026-11-26T10:00:00Z" },
	{ name: "develop", author: "Bob", date: "2026-11-27T10:00:00Z" },
];

const renderSelect = (props: Partial<Parameters<typeof BranchDropdownSelect>[0]> = {}) => {
	const onChange = jest.fn();
	render(
		<TooltipProvider>
			<BranchDropdownSelect
				emptyText="No branches"
				notFoundText="Nothing found"
				onChange={onChange}
				options={OPTIONS}
				placeholder="Choose a branch"
				searchPlaceholder="Search"
				value="master"
				{...props}
			/>
		</TooltipProvider>,
	);
	return onChange;
};

const open = async (name: string) => {
	const trigger = screen.getByRole("button", { name });
	await act(async () => {
		fireEvent.keyDown(trigger, { key: "Enter" });
	});
};

describe("BranchDropdownSelect", () => {
	it("shows the chosen branch and picks another one", async () => {
		const onChange = renderSelect();

		await open("master");
		expect(screen.getByText("Bob")).toBeTruthy();
		fireEvent.click(screen.getByRole("menuitem", { name: /develop/ }));

		expect(onChange).toHaveBeenCalledWith("develop");
	});

	it("narrows the branches to the search", async () => {
		renderSelect();

		await open("master");
		fireEvent.change(screen.getByPlaceholderText("Search"), { target: { value: "dev" } });

		expect(screen.queryByRole("menuitem", { name: /master/ })).toBeNull();
		expect(screen.getByRole("menuitem", { name: /develop/ })).toBeTruthy();

		fireEvent.change(screen.getByPlaceholderText("Search"), { target: { value: "release" } });
		expect(screen.getByText("Nothing found")).toBeTruthy();
	});

	it("shows the placeholder until a branch is chosen and tells there are no branches", async () => {
		renderSelect({ value: "", options: [], note: "Hosted again from the chosen branch" });

		await open("Choose a branch");

		expect(screen.getByText("No branches")).toBeTruthy();
		expect(screen.getByText("Hosted again from the chosen branch")).toBeTruthy();
	});

	it("does not open while disabled", async () => {
		renderSelect({ disabled: true });

		await open("master");

		expect(screen.queryByRole("menu")).toBeNull();
	});
});

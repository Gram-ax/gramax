import type ConfluenceSourceData from "@ext/confluence/core/model/ConfluenceSourceData";
import FieldsConfluenceCloud from "@ext/import/components/FieldsConfluenceCloud";
import type { ImportModalFormSchema } from "@ext/import/model/ImportModalFormSchema";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Form } from "@ui-kit/Form";
import { useForm } from "react-hook-form";

const mockGetSpaces = jest.fn();
jest.mock("@ext/git/actions/Source/makeSourceApi", () => ({
	makeSourceApi: () => ({ getSpaces: mockGetSpaces }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this flag for ES module mocks.
	__esModule: true,
	default: { value: {} },
}));

const sourceData: ConfluenceSourceData = {
	sourceType: SourceType.confluenceCloud,
	domain: "https://example.atlassian.net",
	token: "token",
	userName: "User",
	userEmail: "user@example.com",
};

const ImportForm = ({
	onSubmit,
	sourceType,
}: {
	onSubmit: (data: ImportModalFormSchema) => void;
	sourceType: ConfluenceSourceData["sourceType"];
}) => {
	const form = useForm<ImportModalFormSchema>();
	return (
		<Form asChild {...form}>
			<form onSubmit={form.handleSubmit(onSubmit)}>
				<FieldsConfluenceCloud form={form} sourceData={{ ...sourceData, sourceType }} />
				<button type="submit">Import</button>
			</form>
		</Form>
	);
};

test.each([
	{
		sourceType: SourceType.confluenceCloud,
		duplicateSpaces: [
			{ id: "101", key: "DOCS", name: "Documentation" },
			{ id: "202", key: "HELP", name: "Documentation" },
		],
		expectedValue: "202",
	},
	{
		sourceType: SourceType.confluenceServer,
		duplicateSpaces: [
			{ id: "DOCS", key: "101", name: "Documentation" },
			{ id: "HELP", key: "202", name: "Documentation" },
		],
		expectedValue: "HELP",
	},
] as const)(
	"shows space keys only for repeated names ($sourceType)",
	async ({ sourceType, duplicateSpaces, expectedValue }) => {
		mockGetSpaces.mockResolvedValueOnce([...duplicateSpaces, { id: "303", key: "ROADMAP", name: "Roadmap" }]);
		const onSubmit = jest.fn();
		render(<ImportForm onSubmit={onSubmit} sourceType={sourceType} />);

		fireEvent.click(screen.getByRole("combobox"));
		const spaces = await screen.findAllByRole("option");
		expect(spaces.map((space) => space.textContent)).toEqual([
			"Documentation (DOCS)",
			"Documentation (HELP)",
			"Roadmap",
		]);
		const space = spaces[1];
		fireEvent.pointerMove(space);
		expect(screen.getAllByRole("option", { selected: true })).toEqual([space]);
		fireEvent.click(space);
		fireEvent.click(screen.getByRole("button", { name: "Import" }));

		await waitFor(() =>
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					space: expect.objectContaining({ value: expectedValue, displayName: "Documentation" }),
				}),
				expect.anything(),
			),
		);
	},
);

test("keeps search results distinct when a space name includes another space's key", async () => {
	mockGetSpaces.mockResolvedValue([
		{ id: "101", key: "DOCS", name: "Documentation" },
		{ id: "202", key: "HELP", name: "Documentation" },
		{ id: "303", key: "ARCHIVE", name: "Documentation (DOCS)" },
		{ id: "404", key: "ROADMAP", name: "Roadmap" },
	]);
	render(<ImportForm onSubmit={jest.fn()} sourceType={SourceType.confluenceCloud} />);

	fireEvent.click(screen.getByRole("combobox"));
	await screen.findByRole("option", { name: "Roadmap" });
	fireEvent.change(screen.getByPlaceholderText(t("find2")), { target: { value: "Documentation" } });

	await waitFor(() => {
		const spaces = screen.getAllByRole("option");
		expect(spaces).toHaveLength(3);
		expect(new Set(spaces.map((space) => space.textContent)).size).toBe(3);
		expect(spaces[2].textContent).toBe("Documentation (DOCS)");
	});
});

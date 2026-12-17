import Url from "@core-ui/ApiServices/Types/Url";
import type { Table } from "@ext/tableDB/table";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import DbDiagram, { type DbDiagramData } from "./DbDiagram";

// jsdom has no `Response`; this one keeps what matters here: `body` is a stream and is read once, as in a browser.
const fetchResponse = (text: string, status: number) => {
	const response = {
		ok: status < 300,
		status,
		body: { getReader: () => ({}) },
		bodyUsed: false,
		json: async () => {
			if (response.bodyUsed)
				throw new TypeError("Failed to execute 'json' on 'Response': body stream already read");
			response.bodyUsed = true;
			return JSON.parse(text);
		},
	};
	return response;
};

let mockResponse: () => ReturnType<typeof fetchResponse>;
const mockUrl = Url.fromBasePath("/api/dbDiagram", "", { path: "./diagrams/dataQuality.yaml" });

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => async () => mockResponse(),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({
		getDbDiagramUrl: () => mockUrl,
	}),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));

describe("DbDiagram", () => {
	test.each([
		["a JSON error", () => fetchResponse(JSON.stringify({ message: "no such table" }), 500)],
		["an HTML page", () => fetchResponse("<!--# DFZS --><html></html>", 403)],
	])("shows the diagram error when the server answers %s", async (_, response) => {
		mockResponse = response;
		const unhandled = jest.fn();
		process.on("unhandledRejection", unhandled);

		try {
			render(<DbDiagram src="./diagrams/dataQuality.yaml" tags="" />);

			await waitFor(() => expect(screen.getByText("diagram.error.render-failed")).toBeTruthy());
			expect(screen.getByText("app.error.something-went-wrong")).toBeTruthy();
			expect(unhandled).not.toHaveBeenCalled();
		} finally {
			process.off("unhandledRejection", unhandled);
		}
	});

	test("opens a single table popover on click and closes it without hook errors", async () => {
		const periodTable: Table = {
			code: "period",
			title: { default: "Period" },
			description: { default: "Reporting period" },
			subtitle: "",
			tags: "",
			fields: [
				{
					code: "id",
					title: { default: "Identifier" },
					description: { default: "" },
					sqlType: "bigint",
					primary: true,
					nullable: false,
					refObject: "",
					tags: "",
				},
			],
		};
		const loadTable: Table = {
			code: "load",
			title: { default: "Load" },
			description: { default: "Batch load" },
			subtitle: "",
			tags: "",
			fields: [
				{
					code: "load_id",
					title: { default: "Load ID" },
					description: { default: "" },
					sqlType: "bigint",
					primary: true,
					nullable: false,
					refObject: "",
					tags: "",
				},
			],
		};
		const diagramData: DbDiagramData = {
			width: 500,
			height: 300,
			links: [],
			tables: [
				{
					title: '<rect x="0" y="0" width="120" height="40" /><text class="title">period</text>',
					fields: [],
					table: periodTable,
				},
				{
					title: '<rect x="200" y="0" width="120" height="40" /><text class="title">load</text>',
					fields: [],
					table: loadTable,
				},
			],
		};

		mockResponse = () => fetchResponse(JSON.stringify(diagramData), 200);
		render(
			<TooltipProvider>
				<DbDiagram src="./diagrams/dataQuality.yaml" tags="" />
			</TooltipProvider>,
		);

		const periodTitle = await screen.findByText("period");
		fireEvent.click(periodTitle);

		const dialogs = await screen.findAllByRole("dialog");
		expect(dialogs).toHaveLength(1);
		expect(screen.getByText("Reporting period")).toBeTruthy();

		fireEvent.keyDown(dialogs[0], { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		fireEvent.click(screen.getByText("load"));
		const nextDialogs = await screen.findAllByRole("dialog");
		expect(nextDialogs).toHaveLength(1);
		expect(screen.getByText("Batch load")).toBeTruthy();

		fireEvent.pointerDown(document.body);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});
});

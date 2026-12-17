/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import { downloadDocxFile, resolveDocxFileName } from "./docxDownload";

jest.mock("@app/resolveModule/frontend", () => ({ __esModule: true, default: () => () => null }));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@core-ui/downloadResource", () => ({ downloadFile: jest.fn() }));

const fetchMock = FetchService.fetch as jest.Mock;
const downloadFileMock = jest.mocked(downloadFile);

const apiUrlCreator = {
	getWordSaveUrl: jest.fn(() => ({ toString: () => "/api/word" })),
} as unknown as ApiUrlCreator;

const triggerDocxExport = async (props: {
	fileName: string;
	title: string;
	itemRefPath?: string;
	isCategory?: boolean;
}) => {
	await downloadDocxFile(
		{
			apiUrlCreator,
			isBufferPlatform: false,
			fileName: resolveDocxFileName(props.title, props.fileName),
			isCategory: !!props.isCategory,
			itemRefPath: props.itemRefPath ?? "",
		},
		{ titlePage: false, tocPage: false, titleNumber: false, articleTitle: true },
		new AbortController().signal,
	);
	return downloadFileMock.mock.calls.at(-1);
};

describe("DOCX export file name", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		fetchMock.mockResolvedValue({ ok: true, body: "docx-bytes" });
	});

	test("uses the article title as the exported DOCX file name instead of the markdown file slug", async () => {
		const call = await triggerDocxExport({
			fileName: "getting-started",
			title: "Getting Started",
			itemRefPath: "docs/getting-started.md",
			isCategory: false,
		});

		expect(call).toEqual(["docx-bytes", MimeTypes.docx, "Getting Started.docx"]);
	});

	test("uses the category title instead of the folder slug when exporting a category", async () => {
		const call = await triggerDocxExport({
			fileName: "guides",
			title: "User Guides",
			itemRefPath: "docs/guides/_index.md",
			isCategory: true,
		});

		expect(call).toEqual(["docx-bytes", MimeTypes.docx, "User Guides.docx"]);
	});

	test("uses the catalog title instead of catalogName when exporting a catalog", async () => {
		const call = await triggerDocxExport({
			fileName: "my-docs-repo",
			title: "Product Documentation",
		});

		expect(call).toEqual(["docx-bytes", MimeTypes.docx, "Product Documentation.docx"]);
	});

	test("sanitizes characters forbidden in file names and keeps dots in titles", async () => {
		const call = await triggerDocxExport({
			fileName: "olympiads",
			title: 'Release 2026.11: "dates" <draft> | a*b? c/d\\e',
			itemRefPath: "docs/olympiads.md",
			isCategory: false,
		});

		expect(call).toEqual(["docx-bytes", MimeTypes.docx, "Release 2026.11- -dates- -draft- - a-b- c-d-e.docx"]);
	});

	test("falls back to fileName when the title is empty or whitespace", async () => {
		const call = await triggerDocxExport({
			fileName: "untitled-draft",
			title: "   ",
			itemRefPath: "docs/untitled-draft.md",
			isCategory: false,
		});

		expect(call).toEqual(["docx-bytes", MimeTypes.docx, "untitled-draft.docx"]);
	});

	test.each([".", "..", ".docx", ".DOCX"])(
		"falls back to fileName when the title %j has no usable file stem",
		async (title) => {
			const call = await triggerDocxExport({
				fileName: "getting-started",
				title,
				itemRefPath: "docs/getting-started.md",
				isCategory: false,
			});

			expect(call).toEqual(["docx-bytes", MimeTypes.docx, "getting-started.docx"]);
		},
	);

	test.each(["Release Template.docx", "Release Template.DOCX"])(
		"does not double the .docx extension when the title %j already ends with it",
		async (title) => {
			const call = await triggerDocxExport({
				fileName: "template",
				title,
				itemRefPath: "docs/template.md",
				isCategory: false,
			});

			expect(call).toEqual(["docx-bytes", MimeTypes.docx, "Release Template.docx"]);
		},
	);
});

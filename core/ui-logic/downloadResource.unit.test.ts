import Path from "@core/FileProvider/Path/Path";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { downloadServiceResource } from "@core-ui/downloadResource";
import { toast } from "@ui-kit/Toast";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: {},
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

test("downloads a service resource with its decoded filename", async () => {
	const buffer = Buffer.from("content");
	const getResource = jest.fn().mockResolvedValue({ buffer });
	const create = jest.fn(() => "blob:test");
	Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
	Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: jest.fn() });
	let name: string;
	const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
		this: HTMLAnchorElement,
	) {
		name = this.download;
	});
	await downloadServiceResource(
		{ getResource } as unknown as ResourceServiceType,
		new Path("files/%D1%82%D0%B5%D1%81%D1%82.pdf"),
	);
	expect(name).toBe("тест.pdf");
	expect(create).toHaveBeenCalledWith(expect.any(Blob));
	expect(toast).not.toHaveBeenCalled();
	click.mockRestore();
});

test.each([
	Promise.resolve({ error: new Error("missing") }),
	Promise.resolve({}),
	() => {
		throw new Error("network");
	},
])("reports service download failures", async (response) => {
	const getResource = typeof response === "function" ? response : () => response;
	await downloadServiceResource({ getResource } as unknown as ResourceServiceType, new Path("file.pdf"));
	expect(toast).toHaveBeenCalledTimes(1);
});

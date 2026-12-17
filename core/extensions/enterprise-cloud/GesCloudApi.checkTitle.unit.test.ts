/** @jest-environment node */
import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi } from "./GesCloudApi";

const url = "https://org01.gramax.test";

describe("GesCloudApi.checkCatalogTitle", () => {
	afterEach(() => jest.restoreAllMocks());

	it("posts to /enterprise-cloud/catalog/check-title and returns the taken flag", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ taken: true })));

		await expect(new GesCloudApi(url).checkCatalogTitle("Guide", ["org01/ws/mine"])).resolves.toEqual({
			taken: true,
		});
		expect(fetchMock).toHaveBeenCalledWith(
			`${url}/enterprise-cloud/catalog/check-title`,
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Guide", excludeRepos: ["org01/ws/mine"] }),
				credentials: "include",
			}),
		);
	});

	it("reads 404 as not supported", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 404 }));

		await expect(new GesCloudApi(url).checkCatalogTitle("Guide", [])).resolves.toEqual({ supported: false });
	});

	it("rejects on 503 when the organization cache is unavailable", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 503 }));

		await expect(new GesCloudApi(url).checkCatalogTitle("Guide", [])).rejects.toEqual(new GesError("unavailable"));
	});

	it.each([undefined, {}, { taken: 1 }])("rejects malformed 200 payload: %j", async (payload) => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response(payload === undefined ? "<html>" : JSON.stringify(payload), { status: 200 }),
		);

		await expect(new GesCloudApi(url).checkCatalogTitle("Guide", [])).rejects.toEqual(new GesError("malformed"));
	});
});

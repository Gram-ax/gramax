/**
 * @jest-environment node
 */
import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi, GesCloudHandoffRefusal } from "./GesCloudApi";

const GES_CLOUD_URL = "https://app.gramax.test";

const mockFetchResponse = (status: number, body?: unknown) =>
	jest.spyOn(global, "fetch").mockResolvedValue(
		new Response(body === undefined ? null : JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		}),
	);

describe("GesCloudApi createDesktopHandoff", () => {
	afterEach(() => jest.restoreAllMocks());

	it("returns the handoff code and the organization URL", async () => {
		mockFetchResponse(200, { code: "c0de", organizationUrl: "https://6dtad.gramax.test" });

		expect(await new GesCloudApi(GES_CLOUD_URL).createDesktopHandoff("6dtad")).toEqual({
			code: "c0de",
			organizationUrl: "https://6dtad.gramax.test",
		});
	});

	it.each([
		[401, "unauthorized"],
		[403, "forbidden"],
	])("refuses with %s as %s", async (status, reason) => {
		mockFetchResponse(status);

		const handoff = new GesCloudApi(GES_CLOUD_URL).createDesktopHandoff("6dtad");

		await expect(handoff).rejects.toBeInstanceOf(GesCloudHandoffRefusal);
		await expect(handoff).rejects.toMatchObject({ reason });
	});

	it("throws on a server error", async () => {
		mockFetchResponse(500);

		await expect(new GesCloudApi(GES_CLOUD_URL).createDesktopHandoff("6dtad")).rejects.toEqual(
			new GesError("unavailable"),
		);
	});
});

/** @jest-environment node */
import DocportalApiResponse from "./DocportalApiResponse";

describe("DocportalApiResponse", () => {
	test("sends every cookie set while handling the request as its own Set-Cookie header", () => {
		const res = new DocportalApiResponse(new Response());
		// nookies keeps the cookies of one response as an array under `Set-Cookie`.
		res.setHeader("Set-Cookie", ["user=a; Max-Age=60; Path=/", "storage=b; Max-Age=60; Path=/"] as never);
		res.redirect("/");

		const response = res.getBunResponse();

		expect(response.headers.getSetCookie()).toEqual([
			"user=a; Max-Age=60; Path=/",
			"storage=b; Max-Age=60; Path=/",
		]);
		expect(response.status).toBe(307);
		expect(response.headers.get("Location")).toBe("/");
	});

	test("keeps the body and headers of a response without cookies", async () => {
		const res = new DocportalApiResponse(new Response());
		res.setHeader("Content-Type", "text/plain");
		res.send("ok");

		const response = res.getBunResponse();

		expect(response.headers.getSetCookie()).toEqual([]);
		expect(response.headers.get("Content-Type")).toBe("text/plain");
		expect(await response.text()).toBe("ok");
	});
});

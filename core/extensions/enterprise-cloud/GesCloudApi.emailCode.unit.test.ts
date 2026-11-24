/**
 * @jest-environment node
 */
import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi } from "./GesCloudApi";

const GES_CLOUD_URL = "https://app.gramax.test";

const mockFetchResponse = (status: number, body?: unknown) =>
	jest.spyOn(global, "fetch").mockResolvedValue(
		new Response(body === undefined ? null : JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		}),
	);

describe("GesCloudApi email code", () => {
	afterEach(() => jest.restoreAllMocks());

	describe("sendEmailCode", () => {
		it("posts the email and reports a sent code", async () => {
			const fetchMock = mockFetchResponse(200, { codeLength: 6, scope: "emailBlock", retryAfterSeconds: 900 });

			const result = await new GesCloudApi(GES_CLOUD_URL).sendEmailCode("user@example.com");

			expect(result).toEqual({
				resultType: "sent",
				codeLength: 6,
				throttleReason: "sendLimitReached",
				retryAfterSeconds: 900,
			});
			expect(fetchMock).toHaveBeenCalledWith(
				`${GES_CLOUD_URL}/enterprise-cloud/sso/email/send`,
				expect.objectContaining({
					method: "POST",
					credentials: "include",
					body: JSON.stringify({ email: "user@example.com" }),
				}),
			);
		});

		it.each([
			["email", "tooFrequent"],
			["emailBlock", "sendLimitReached"],
			["service", "serviceBusy"],
		])("reports the remaining time when the %s limit is reached", async (scope, reason) => {
			mockFetchResponse(429, { scope, retryAfterSeconds: 42 });

			expect(await new GesCloudApi(GES_CLOUD_URL).sendEmailCode("user@example.com")).toEqual({
				resultType: "rejected",
				reason,
				retryAfterSeconds: 42,
			});
		});

		it("reports an invalid email", async () => {
			mockFetchResponse(400, { message: "Valid email is required" });

			expect(await new GesCloudApi(GES_CLOUD_URL).sendEmailCode("invalid")).toEqual({
				resultType: "rejected",
				reason: "invalidEmail",
			});
		});

		it("throws on a server error", async () => {
			mockFetchResponse(500, { message: "Failed to send email code" });

			await expect(new GesCloudApi(GES_CLOUD_URL).sendEmailCode("user@example.com")).rejects.toEqual(
				new GesError("unavailable"),
			);
		});
	});

	describe("verifyEmailCode", () => {
		it("posts the params and returns the redirect url of a web login", async () => {
			const fetchMock = mockFetchResponse(200, { redirectUrl: "https://org01.gramax.test/" });
			const params = {
				email: "user@example.com",
				code: "012345",
				client: "web" as const,
				from: `${GES_CLOUD_URL}/`,
			};

			const result = await new GesCloudApi(GES_CLOUD_URL).verifyEmailCode(params);

			expect(result).toEqual({ resultType: "verified", redirectUrl: "https://org01.gramax.test/" });
			expect(fetchMock).toHaveBeenCalledWith(
				`${GES_CLOUD_URL}/enterprise-cloud/sso/email/verify`,
				expect.objectContaining({ method: "POST", credentials: "include", body: JSON.stringify(params) }),
			);
		});

		it("returns the handoff code of a desktop login", async () => {
			mockFetchResponse(200, { oneTimeCode: "handoff-1" });

			const result = await new GesCloudApi(GES_CLOUD_URL).verifyEmailCode({
				email: "user@example.com",
				code: "012345",
				client: "desktop",
			});

			expect(result).toEqual({ resultType: "verified", oneTimeCode: "handoff-1" });
		});

		it.each([
			[
				{ reason: "invalid", attemptsLeft: 3 },
				{ resultType: "rejected", reason: "invalidCode", attemptsLeft: 3 },
			],
			[{ reason: "expired" }, { resultType: "rejected", reason: "codeExpired" }],
		])("maps the rejection response %p", async (response, rejection) => {
			mockFetchResponse(401, response);

			const result = await new GesCloudApi(GES_CLOUD_URL).verifyEmailCode({
				email: "user@example.com",
				code: "012345",
				client: "desktop",
			});

			expect(result).toEqual(rejection);
		});

		it("throws on a server error", async () => {
			mockFetchResponse(500);

			await expect(
				new GesCloudApi(GES_CLOUD_URL).verifyEmailCode({
					email: "user@example.com",
					code: "012345",
					client: "desktop",
				}),
			).rejects.toEqual(new GesError("unavailable"));
		});
	});
});

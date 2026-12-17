import {
	GesError,
	gesErrorCodeByResponse,
	gesErrorCodeByStatus,
	requestGes,
	toGesErrorCode,
} from "@ext/enterprise/errors/GesError";

const response = (status: number, body?: unknown) =>
	({
		status,
		json: async () => {
			if (body === undefined) throw new SyntaxError("Unexpected end of JSON input");
			return body;
		},
	}) as Response;

describe("gesErrorCodeByStatus", () => {
	it.each([
		[401, "unauthorized"],
		[403, "unauthorized"],
		[404, "not-found"],
		[400, "invalid"],
		[422, "invalid"],
		[500, "unavailable"],
		[503, "unavailable"],
	] as const)("maps %i to %s", (status, code) => {
		expect(gesErrorCodeByStatus(status)).toBe(code);
	});
});

describe("toGesErrorCode", () => {
	it("keeps the code of a GesError", () => {
		expect(toGesErrorCode(new GesError("offline"))).toBe("offline");
	});

	it("reports anything else as unknown", () => {
		expect(toGesErrorCode(new TypeError("boom"))).toBe("unknown");
		expect(toGesErrorCode(undefined)).toBe("unknown");
	});
});

describe("gesErrorCodeByResponse", () => {
	it("recognizes missing content only on a refused layout save", async () => {
		await expect(gesErrorCodeByResponse(response(400, { reason: "MISSING_WIDGET_CONTENT" }))).resolves.toBe(
			"workspace-layout-changed",
		);
		await expect(gesErrorCodeByResponse(response(500, { reason: "MISSING_WIDGET_CONTENT" }))).resolves.toBe(
			"unavailable",
		);
	});
	it("recognizes a rejected stale catalog ACL", async () => {
		await expect(gesErrorCodeByResponse(response(409, { reason: "CatalogConfigConflict" }))).resolves.toBe(
			"catalog-access-conflict",
		);
		await expect(gesErrorCodeByResponse(response(409))).resolves.toBe("invalid");
	});

	it("tells a save the settings storage refused", async () => {
		await expect(gesErrorCodeByResponse(response(503, { reason: "ConfigStorageUnavailable" }))).resolves.toBe(
			"config-storage-unavailable",
		);
	});

	it("reads any other unavailable GES as unavailable", async () => {
		await expect(gesErrorCodeByResponse(response(503))).resolves.toBe("unavailable");
		await expect(gesErrorCodeByResponse(response(503, { reason: "Other" }))).resolves.toBe("unavailable");
	});

	it("tells an archive save the server refused", async () => {
		await expect(gesErrorCodeByResponse(response(400, { reason: "GroupArchiveRefused" }))).resolves.toBe(
			"group-archive-refused",
		);
	});

	it("keeps the editor role rule for a refused request", async () => {
		await expect(
			gesErrorCodeByResponse(response(400, { reason: "EditorRoleRequiresWorkspaceEditor" })),
		).resolves.toBe("workspace-editor-required");
		await expect(gesErrorCodeByResponse(response(400, { reason: "ConfigStorageUnavailable" }))).resolves.toBe(
			"invalid",
		);
	});

	it("recognizes widget storage outages without treating all 503 responses as storage failures", async () => {
		await expect(gesErrorCodeByResponse(response(503, { reason: "WidgetStorageUnavailable" }))).resolves.toBe(
			"widget-storage-unavailable",
		);
		await expect(gesErrorCodeByResponse(response(500, { reason: "WidgetStorageUnavailable" }))).resolves.toBe(
			"unavailable",
		);
	});

	it.each([
		["LAST_OWNED_ORGANIZATION", "last-owned-organization"],
		["ACTIVE_PAID_SUBSCRIPTION", "active-paid-subscription"],
		["LEGAL_ENTITY_ORGANIZATION", "legal-entity-organization"],
		["PENDING_PAYMENT_EXISTS", "pending-payment-exists"],
	] as const)("recognizes 409 organization deletion refusal %s as %s", async (reason, expectedCode) => {
		await expect(gesErrorCodeByResponse(response(409, { reason }))).resolves.toBe(expectedCode);
		await expect(gesErrorCodeByResponse(response(400, { reason }))).resolves.toBe("invalid");
	});
});

describe("requestGes", () => {
	it("passes a successful response through", async () => {
		const res = { ok: true, status: 200 } as Response;
		await expect(requestGes("GET", async () => res)).resolves.toBe(res);
	});

	it("turns a failed status into its code, keeping the request in the cause", async () => {
		const error = await requestGes(
			"GET",
			async () => ({ ok: false, status: 500, url: "https://ges/x" }) as Response,
		).catch((e) => e);
		expect(error).toBeInstanceOf(GesError);
		expect(toGesErrorCode(error)).toBe("unavailable");
		expect((error as GesError).cause).toMatchObject({ name: "GET https://ges/x", message: "500" });
	});

	it("turns a lost connection into offline", async () => {
		const error = await requestGes("POST", () => Promise.reject(new TypeError("Failed to fetch"))).catch((e) => e);
		expect(toGesErrorCode(error)).toBe("offline");
	});

	it("turns a timeout into offline", async () => {
		const timeout = new DOMException("The operation timed out.", "TimeoutError");
		const error = await requestGes("GET", () => Promise.reject(timeout)).catch((e) => e);
		expect(toGesErrorCode(error)).toBe("offline");
	});

	it("rethrows an abort the caller asked for", async () => {
		const abort = new DOMException("The operation was aborted.", "AbortError");
		await expect(requestGes("GET", () => Promise.reject(abort))).rejects.toBe(abort);
	});

	it("returns a handled status to the caller", async () => {
		const res = { ok: false, status: 404 } as Response;
		await expect(requestGes("GET", async () => res, [401, 404])).resolves.toBe(res);
	});
});

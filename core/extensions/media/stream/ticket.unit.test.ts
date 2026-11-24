/** @jest-environment node */
import { toBase64Url } from "./base64";
import { TicketSigner } from "./ticket";

const NOW = Date.parse("2026-10-07T12:00:00Z");
const SECRET = "a-secret-that-is-at-least-32-bytes-long";
const FIELDS = {
	remote: "gx/test/docs",
	oid: "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1",
	size: 1000,
	mime: "video/mp4" as const,
};

const signRaw = async (secret: string, fields: unknown[]): Promise<string> => {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
		"sign",
	]);
	const payload = encoder.encode(JSON.stringify(fields));
	const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, payload));
	return `${toBase64Url(payload)}.${toBase64Url(signature)}`;
};

describe("TicketSigner", () => {
	it("verifies its own ticket and reads its fields back", async () => {
		const signer = await TicketSigner.create(1800);
		const issued = await signer.issue(FIELDS, NOW);

		expect(issued.expiresAt).toBe(NOW + 1800 * 1000);
		expect(await signer.verify(issued.ticket, NOW + 1000)).toEqual({
			kind: "valid",
			ticket: { ...FIELDS, exp: NOW / 1000 + 1800 },
		});
	});

	it("signs the viewer of a ticket with the rest of it, as a keyed digest of the user's id", async () => {
		const signer = await TicketSigner.create(1800, SECRET);
		const viewer = await signer.viewerKey("reader@example.com");
		const { ticket } = await signer.issue({ ...FIELDS, viewer }, NOW);

		expect(viewer).toMatch(/^[\w-]{22}$/);
		expect(viewer).not.toBe(await signer.viewerKey("other@example.com"));
		const sha256 = new Uint8Array(
			await crypto.subtle.digest("SHA-256", new TextEncoder().encode("reader@example.com")),
		);
		expect(viewer).not.toBe(toBase64Url(sha256.slice(0, 16)));
		expect(await (await TicketSigner.create(1800)).viewerKey("reader@example.com")).not.toBe(viewer);
		expect(atob(ticket.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("reader");
		expect(await signer.verify(ticket, NOW)).toEqual({
			kind: "valid",
			ticket: { ...FIELDS, viewer, exp: NOW / 1000 + 1800 },
		});

		const exp = NOW / 1000 + 1800;
		const [, signature] = ticket.split(".");
		const otherViewer = await signer.viewerKey("other@example.com");
		const forged = toBase64Url(
			new TextEncoder().encode(
				JSON.stringify(["m1", FIELDS.remote, FIELDS.oid, FIELDS.size, FIELDS.mime, exp, otherViewer]),
			),
		);
		expect(await signer.verify(`${forged}.${signature}`, NOW)).toEqual({
			kind: "rejected",
			reason: "bad-signature",
		});
	});

	it("refuses a ticket after it expires", async () => {
		const signer = await TicketSigner.create(60);
		const { ticket } = await signer.issue(FIELDS, NOW);
		expect(await signer.verify(ticket, NOW + 60 * 1000)).toEqual({ kind: "rejected", reason: "expired" });
	});

	it("refuses a ticket of another process", async () => {
		const issuer = await TicketSigner.create(60);
		const other = await TicketSigner.create(60);
		const { ticket } = await issuer.issue(FIELDS, NOW);
		expect(await other.verify(ticket, NOW)).toEqual({ kind: "rejected", reason: "bad-signature" });
	});

	it("accepts a ticket of a replica that shares the secret", async () => {
		const issuer = await TicketSigner.create(60, SECRET);
		const replica = await TicketSigner.create(60, SECRET);
		const { ticket } = await issuer.issue(FIELDS, NOW);
		expect((await replica.verify(ticket, NOW)).kind).toBe("valid");
	});

	it("refuses a forged payload under a genuine signature", async () => {
		const signer = await TicketSigner.create(60);
		const { ticket } = await signer.issue(FIELDS, NOW);
		const [, signature] = ticket.split(".");
		const forged = toBase64Url(
			new TextEncoder().encode(
				JSON.stringify(["m1", "gx/other/repo", FIELDS.oid, 1000, "video/mp4", NOW / 1000 + 60, null]),
			),
		);
		expect(await signer.verify(`${forged}.${signature}`, NOW)).toEqual({
			kind: "rejected",
			reason: "bad-signature",
		});
	});

	it.each([
		["a mime outside the list", ["m1", FIELDS.remote, FIELDS.oid, 1000, "text/html", NOW / 1000 + 60, null]],
		["an unknown version", ["m0", FIELDS.remote, FIELDS.oid, 1000, "video/mp4", NOW / 1000 + 60, null]],
		["a short oid", ["m1", FIELDS.remote, "abc", 1000, "video/mp4", NOW / 1000 + 60, null]],
		["a fractional size", ["m1", FIELDS.remote, FIELDS.oid, 10.5, "video/mp4", NOW / 1000 + 60, null]],
		["a remote with spaces", ["m1", "gx/a b", FIELDS.oid, 1000, "video/mp4", NOW / 1000 + 60, null]],
		["an extra field", ["m1", FIELDS.remote, FIELDS.oid, 1000, "video/mp4", NOW / 1000 + 60, null, "x"]],
		["a viewer that is no key", ["m1", FIELDS.remote, FIELDS.oid, 1000, "video/mp4", NOW / 1000 + 60, "a@b.c"]],
		["no viewer field", ["m1", FIELDS.remote, FIELDS.oid, 1000, "video/mp4", NOW / 1000 + 60]],
	])("refuses a correctly signed ticket with %s", async (_, fields) => {
		const signer = await TicketSigner.create(60, SECRET);
		expect(await signer.verify(await signRaw(SECRET, fields), NOW)).toEqual({
			kind: "rejected",
			reason: "malformed",
		});
	});

	it("reads a ticket only in its own spelling, not with the spare bits of its last character set", async () => {
		const signer = await TicketSigner.create(60);
		const { ticket } = await signer.issue(FIELDS, NOW);
		const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
		const last = alphabet.indexOf(ticket.at(-1));
		// A 32-byte signature ends in a character that carries 4 bits of it and 2 spare ones.
		const respelled = [1, 2, 3].map((spare) => `${ticket.slice(0, -1)}${alphabet[last ^ spare]}`);

		for (const value of respelled)
			expect(await signer.verify(value, NOW)).toEqual({ kind: "rejected", reason: "malformed" });
	});

	it.each(["", "abc", "a.b.c", "!!.??", "a."])("refuses the malformed ticket %p", async (value) => {
		const signer = await TicketSigner.create(60);
		expect(await signer.verify(value, NOW)).toEqual({ kind: "rejected", reason: "malformed" });
	});

	it("will not issue a ticket for a mime outside the list", async () => {
		const signer = await TicketSigner.create(60);
		await expect(signer.issue({ ...FIELDS, mime: "text/html" as never }, NOW)).rejects.toThrow("unsupported mime");
	});

	it("will not start with a short shared secret", async () => {
		await expect(TicketSigner.create(60, "short")).rejects.toThrow("shorter than 32 bytes");
	});
});

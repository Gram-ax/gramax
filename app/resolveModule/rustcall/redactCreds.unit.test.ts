import redactCreds from "./redactCreds";

/** A failed git call's args land in the error details, which people paste into public issues. */
describe("redactCreds", () => {
	const creds = () => ({
		authorName: "Ada Lovelace",
		authorEmail: "ada@example.com",
		accessToken: "glpat-secret",
		username: "git",
		protocol: "https",
	});

	test("replaces the token and the author's personal data", () => {
		const args = { repoPath: "/gramax-docs", creds: creds() };
		redactCreds(args);

		expect(args.creds.accessToken).toBe("<redacted>");
		expect(args.creds.authorName).toBe("<redacted>");
		expect(args.creds.authorEmail).toBe("<redacted>");
	});

	test("keeps how we authenticated, and everything outside the creds block", () => {
		const args = { repoPath: "/gramax-docs", creds: creds() };
		redactCreds(args);

		expect(args.creds.username).toBe("git");
		expect(args.creds.protocol).toBe("https");
		expect(args.repoPath).toBe("/gramax-docs");
	});

	test("nothing personal survives being stringified, which is what the backends do next", () => {
		const args = { repoPath: "/gramax-docs", creds: creds() };
		redactCreds(args);
		const serialised = JSON.stringify(args);

		expect(serialised).not.toContain("Ada Lovelace");
		expect(serialised).not.toContain("ada@example.com");
		expect(serialised).not.toContain("glpat-secret");
	});

	test("mutates in place — the backends stringify the object they passed in", () => {
		const args = { creds: creds() };
		const before = args.creds;

		expect(redactCreds(args)).toBeUndefined();
		expect(args.creds).toBe(before);
	});

	test("leaves an empty field alone rather than inventing a redacted one", () => {
		const args = { creds: { authorName: "", authorEmail: "", accessToken: "" } };
		redactCreds(args);

		expect(args.creds).toEqual({ authorName: "", authorEmail: "", accessToken: "" });
	});

	test("survives the shapes the fs commands pass, which carry no creds at all", () => {
		expect(() => redactCreds(undefined)).not.toThrow();
		expect(() => redactCreds(null)).not.toThrow();
		expect(() => redactCreds({ path: "/gramax-docs" })).not.toThrow();
	});
});

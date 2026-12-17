import type { MailSettings } from "../../../../core/extensions/enterprise/logic/mailSettings";
import * as client from "../../../../core/extensions/enterprise/logic/mailSettings";
import * as server from "../../../../services/core/Logic/MailProvider/mailSettings";

describe.each([
	["client", client],
	["server", server],
] as const)("%s mail settings", (_name, implementation) => {
	const { getMailSettingsErrors, getMailSettingsTypeErrors, isMailConfigured, readMailSettings } = implementation;

	const configured: MailSettings = {
		sender: "sender@example.com",
		smtp: { host: "smtp.example.com", port: 587, user: "user", password: "secret" },
	};

	test.each([
		[{ ...configured, sender: 123 }, "sender"],
		[{ ...configured, smtp: { ...configured.smtp, host: 123 } }, "host"],
		[{ ...configured, smtp: { ...configured.smtp, user: false } }, "user"],
		[{ ...configured, smtp: { ...configured.smtp, password: ["secret"] } }, "password"],
		[{ ...configured, smtp: { ...configured.smtp, port: "587" } }, "port"],
	] as const)("reports invalid stored field types without coercing them to valid values: %p", (stored, field) => {
		expect(isMailConfigured(stored)).toBe(true);
		expect(getMailSettingsErrors(stored)).toContain(field);
		expect(getMailSettingsTypeErrors(stored)).toContain(field);
		const form = readMailSettings(stored);
		expect(typeof form.sender).toBe("string");
		expect(typeof form.smtp.host).toBe("string");
		expect(typeof form.smtp.user).toBe("string");
		expect(typeof form.smtp.password).toBe("string");
		expect(typeof form.smtp.port).toBe("number");
	});

	test.each([123, false, 0, "", [], { sender: 123 }, { smtp: "invalid" }, { smtp: { user: 123 } }])(
		"does not confuse malformed configuration with disabled mail: %p",
		(stored) => {
			expect(isMailConfigured(stored)).toBe(true);
			expect(getMailSettingsErrors(stored).length).toBeGreaterThan(0);
			expect(getMailSettingsTypeErrors(stored).length).toBeGreaterThan(0);
			expect(() => readMailSettings(stored)).not.toThrow();
		},
	);

	test("opens a saved configuration without SMTP fields without hiding missing settings", () => {
		const stored = { sender: "sender@example.com" };
		const settings = readMailSettings(stored);
		expect(settings).toEqual({
			sender: stored.sender,
			smtp: { host: "", port: 0, user: "", password: "" },
		});
		expect(getMailSettingsErrors(settings)).toEqual(["host", "port"]);
		expect(stored).toEqual({ sender: "sender@example.com" });
	});

	test("preserves a partial SMTP configuration and requires its missing port", () => {
		const settings = readMailSettings({ sender: configured.sender, smtp: { host: "smtp.example.com" } });
		expect(settings.smtp).toEqual({ host: "smtp.example.com", port: 0, user: "", password: "" });
		expect(getMailSettingsErrors(settings)).toEqual(["port"]);
		settings.smtp.port = 587;
		expect(getMailSettingsErrors(settings)).toEqual([]);
	});

	test("uses the default port only when there is no saved configuration", () => {
		expect(readMailSettings().smtp.port).toBe(587);
		expect(isMailConfigured(readMailSettings())).toBe(false);
		expect(readMailSettings(configured)).toEqual(configured);
	});

	test("preserves the legacy notification channel when editing SMTP settings", () => {
		const stored = { ...configured, notificationChannel: "mail" };
		expect(readMailSettings(stored)).toEqual(stored);
	});

	test.each([
		{ sender: "", smtp: { host: "", port: 587, user: "", password: "" } },
		{ sender: "", smtp: { host: "", port: 0, user: "", password: "" } },
	])("empty settings disable mail without validation errors", (settings) => {
		expect(isMailConfigured(settings)).toBe(false);
		expect(getMailSettingsErrors(settings)).toEqual([]);
	});

	test.each([
		[{ ...configured, sender: "" }, ["sender"]],
		[{ ...configured, sender: "not-an-email" }, ["sender"]],
		[{ ...configured, smtp: { ...configured.smtp, host: "https://smtp.example.com/path" } }, ["host"]],
		[{ ...configured, smtp: { ...configured.smtp, host: " smtp.example.com" } }, ["host"]],
		[{ ...configured, smtp: { ...configured.smtp, port: 65536 } }, ["port"]],
		[{ ...configured, smtp: { ...configured.smtp, port: 12.5 } }, ["port"]],
		[{ ...configured, smtp: { ...configured.smtp, user: " " } }, ["user"]],
		[{ ...configured, smtp: { ...configured.smtp, password: "" } }, ["password"]],
	] as const)("identifies the invalid fields without changing settings: %p", (settings, errors) => {
		expect(getMailSettingsErrors(settings)).toEqual(errors);
	});

	test.each([
		configured,
		{ ...configured, smtp: { ...configured.smtp, host: "mail", user: "", password: "" } },
		{ ...configured, smtp: { ...configured.smtp, host: "::1" } },
		{ ...configured, smtp: { ...configured.smtp, password: " password with spaces " } },
	])("accepts configured mail including unauthenticated relay and IPv6: %p", (settings) => {
		expect(isMailConfigured(settings)).toBe(true);
		expect(getMailSettingsErrors(settings)).toEqual([]);
	});
});

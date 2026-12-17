import validateEmail from "../../../logic/utils/validateEmail";
import { isNotificationChannel, type NotificationChannel } from "./NotificationChannels";

export interface MailSettings {
	notificationChannel?: NotificationChannel;
	sender: string;
	smtp: { host: string; port: number; user: string; password: string };
}

export type MailField = "sender" | "host" | "port" | "user" | "password";

export type StoredMailSettings = {
	sender?: unknown;
	smtp?: { host?: unknown; port?: unknown; user?: unknown; password?: unknown };
};

const stringFields = ["sender", "host", "user", "password"] as const;
const isRecord = (value: unknown): value is Record<string, unknown> =>
	Object.prototype.toString.call(value) === "[object Object]";

const mailFields = (value: unknown): Record<MailField, unknown> => {
	const settings = isRecord(value) ? value : {};
	const smtp = isRecord(settings.smtp) ? settings.smtp : {};
	return { sender: settings.sender, host: smtp.host, port: smtp.port, user: smtp.user, password: smtp.password };
};

export const readMailSettings = (value?: unknown): MailSettings => {
	const fields = mailFields(value);
	const channel = isRecord(value) ? value.notificationChannel : undefined;
	const text = (field: MailField) => {
		const stored = fields[field];
		return ["string", "number", "boolean"].includes(typeof stored) ? String(stored) : "";
	};
	return {
		...(isNotificationChannel(channel) && { notificationChannel: channel }),
		sender: text("sender"),
		smtp: {
			host: text("host"),
			port:
				value == null ? 587 : typeof fields.port === "number" && Number.isFinite(fields.port) ? fields.port : 0,
			user: text("user"),
			password: text("password"),
		},
	};
};

export const getMailSettingsTypeErrors = (value: unknown): MailField[] => {
	if (value == null) return [];
	if (!isRecord(value)) return ["sender", "host", "port"];
	const fields = mailFields(value);
	const errors: MailField[] = stringFields.filter(
		(field) => fields[field] != null && typeof fields[field] !== "string",
	);
	if (value.smtp != null && !isRecord(value.smtp)) errors.push("host", "port");
	if (fields.port != null && (typeof fields.port !== "number" || !Number.isFinite(fields.port))) errors.push("port");
	return errors;
};

export const isMailConfigured = (value: unknown): boolean => {
	if (value == null) return false;
	if (!isRecord(value) || (value.smtp != null && !isRecord(value.smtp))) return true;
	const fields = mailFields(value);
	return (
		stringFields.some((field) => {
			const stored = fields[field];
			return typeof stored === "string" ? stored.trim().length > 0 : stored != null;
		}) ||
		(fields.port != null && (typeof fields.port !== "number" || (fields.port !== 0 && fields.port !== 587)))
	);
};

export const getMailSettingsErrors = (settings: unknown): MailField[] => {
	if (!isMailConfigured(settings)) return [];
	const errors = getMailSettingsTypeErrors(settings);
	const fields = mailFields(settings);
	if (typeof fields.sender !== "string" || !validateEmail(fields.sender)) errors.push("sender");
	if (typeof fields.host !== "string" || !fields.host || /[\s/@?#]/.test(fields.host)) errors.push("host");
	if (typeof fields.port !== "number" || !Number.isInteger(fields.port) || fields.port < 1 || fields.port > 65535)
		errors.push("port");
	const user = typeof fields.user === "string" ? fields.user : "";
	const password = typeof fields.password === "string" ? fields.password : "";
	if ((user || password) && !user.trim()) errors.push("user");
	if (user.trim() && !password) errors.push("password");
	return [...new Set(errors)];
};

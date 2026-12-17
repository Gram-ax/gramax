export type ComponentId = "git" | "database" | "ai" | "renderer" | "portal" | "smtp";
export type ComponentStatus = "healthy" | "degraded" | "unhealthy" | "disabled" | "initializing" | "stale" | "unknown";
export type SystemWarning = "license" | "license-warning" | "configuration" | "permissions" | "metrics";

export const smtpIssueByCode = {
	SMTP_MISCONFIGURED: "configuration",
	SMTP_AUTH_FAILED: "authentication",
	SMTP_SERVER_FAILED: "server",
	SMTP_CONNECTION_FAILED: "connection",
	SMTP_TLS_FAILED: "tls",
	SMTP_TIMEOUT: "timeout",
	SMTP_UNAVAILABLE: "unavailable",
} as const;
export type SmtpIssue = (typeof smtpIssueByCode)[keyof typeof smtpIssueByCode];

export interface ComponentHealth {
	id: ComponentId;
	status: ComponentStatus;
	checkedAt?: string;
	issue?: SmtpIssue;
}

export interface SystemStatus {
	staleAfterMs: number;
	status: "healthy" | "degraded" | "unhealthy";
	components: ComponentHealth[];
	warnings: SystemWarning[];
}

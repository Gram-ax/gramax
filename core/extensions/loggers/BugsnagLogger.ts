import type { AppConfig } from "@app/config/AppConfig";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { Event } from "@bugsnag/js";
import bugsnag from "@dynamicImports/bugsnag";
import normalizeStacktrace from "@ext/bugsnag/logic/normalizeStacktrace";
import getDiagnosticsSessionId from "@ext/loggers/diagnostics/logic/sessionId";
import { getRecentSpans } from "@ext/loggers/opentelemetry";
import { REDACTED, scrubText } from "@ext/loggers/redactSecrets";
import sendBug from "../bugsnag/logic/sendBug";
import BaseLogger from "./BaseLogger";
import type Logger from "./Logger";

/** Bugsnag drops every piece of metadata, the session code too, from a report over 1 MB; 200 real records reach 549 KB. */
const RECENT_SPANS_IN_REPORT = 100;

export default class BugsnagLogger extends BaseLogger implements Logger {
	private constructor() {
		super();
	}

	static async init(config: AppConfig): Promise<BugsnagLogger> {
		const bugsnagStarted = await BugsnagLogger._startBugsnag(config);
		if (bugsnagStarted) console.log(`Bugsnag is started! [AppVersion:${config.buildVersion}]`);
		return new BugsnagLogger();
	}

	private static async _startBugsnag(config: AppConfig) {
		if (!config.bugsnagApiKey) return;
		const Bugsnag = (await bugsnag()).default;
		const target = getExecutingEnvironment().toUpperCase();
		const onError = (e: Event) => {
			if (this._isBrowserNoise(e)) return false;
			e.errors.forEach((e) => {
				e.errorMessage = scrubText(e.errorMessage);
				if (!e.errorMessage.includes(target)) e.errorMessage = `[${target}] ${e.errorMessage}`;
				normalizeStacktrace(e.stacktrace);
			});
			e.addMetadata("session", { id: getDiagnosticsSessionId() });
			e.addMetadata("logs", { spans: getRecentSpans().slice(-RECENT_SPANS_IN_REPORT) });
			e.addMetadata("logic_props", {
				"1-config": this._getSanitizedConfig(config),
			});
		};
		// The error boundary of the UI may have started it first.
		if (Bugsnag.isStarted()) Bugsnag.addOnError(onError);
		else
			Bugsnag.start({
				releaseStage: "production",
				apiKey: config.bugsnagApiKey,
				appVersion: config.buildVersion,
				onError,
			});
		return true;
	}

	// Browsers raise this as a window error when a ResizeObserver callback resizes what it observes; nothing breaks.
	private static _isBrowserNoise(event: Event): boolean {
		return event.errors.some((error) => error.errorMessage.startsWith("ResizeObserver loop"));
	}

	private static _getSanitizedConfig(config: AppConfig) {
		const sanitizedConfig: AppConfig = {
			...config,
			tokens: {
				cookie: this._redactIfPresent(config.tokens.cookie),
				share: this._redactIfPresent(config.tokens.share),
				healthcheck: this._redactIfPresent(config.tokens.healthcheck),
			},
			admin: {
				login: this._redactIfPresent(config.admin.login),
				password: this._redactIfPresent(config.admin.password),
			},
			mail: {
				user: this._redactIfPresent(config.mail.user),
				password: this._redactIfPresent(config.mail.password),
			},
			bugsnagApiKey: this._redactIfPresent(config.bugsnagApiKey),
			portalAi: {
				...config.portalAi,
				token: this._redactIfPresent(config.portalAi.token),
			},
		};
		return sanitizedConfig;
	}

	private static _redactIfPresent(value: string | null): string | null {
		return value ? REDACTED : value;
	}

	logError(e: Error, errorDisplayed?: boolean) {
		if (!this._checkErrorLogLevel()) return;
		if (errorDisplayed)
			void bugsnag().then(({ default: Bugsnag }) => Bugsnag.addMetadata("user", "errorDisplayed", true));
		void sendBug(e);
	}

	logWarning(message: string) {
		if (this._checkWarningLogLevel()) console.warn(message);
	}

	logInfo(message: string) {
		if (this._checkInfoLogLevel()) console.log(message);
	}

	logTrace(message: string) {
		if (this._checkTraceLogLevel) console.log(message);
	}
}

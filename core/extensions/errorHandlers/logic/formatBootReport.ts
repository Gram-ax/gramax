import type { BootErrorInfo, BootReport, BootStage } from "./BootError";

const STAGE_NAMES: Record<BootStage, string> = {
	preflight: "browser check",
	download: "download",
	compile: "compile",
	threads: "thread start",
	storage: "storage mount",
	ready: "startup",
};

const KB = 1024;
const MB = KB * 1024;

const size = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.round(bytes / KB)} KB`);

const downloadLine = ({ downloaded, downloadTotal }: BootReport) => {
	if (downloadTotal === undefined) return `Downloaded: ${size(downloaded)}`;
	const left = downloadTotal - downloaded;
	if (left <= 0) return `Downloaded: ${size(downloadTotal)}, complete`;
	return `Downloaded: ${size(downloaded)} of ${size(downloadTotal)}, ${size(left)} left`;
};

const stageLine = ({ stage, stalledAfterMs }: BootReport) => {
	const stalled = stalledAfterMs === undefined ? "" : ` (no progress for ${stalledAfterMs} ms)`;
	return `Stage: ${STAGE_NAMES[stage]}${stalled}`;
};

// A runtime stack already opens with `name: message`; heading it with the same line would print it twice.
const errorText = ({ name, message, stack }: BootErrorInfo) => {
	const head = `${name}: ${message}`;
	if (!stack) return head;
	return stack.startsWith(head) ? stack : `${head}\n${stack}`;
};

const section = (title: string, lines: string[]) => (lines.length ? ["", title, ...lines] : []);

/** The record the boot error page shows and copies, and Bugsnag carries: what a person reads, not a dump. */
const formatBootReport = (report: BootReport): string => {
	const timings = Object.entries(report.durations).map(
		([stage, ms]) => `  ${STAGE_NAMES[stage as BootStage]}: ${ms} ms`,
	);
	const device = [
		report.deviceMemory && `${report.deviceMemory} GB memory`,
		`${report.hardwareConcurrency} cores`,
	].filter(Boolean);

	return [
		`Reference: ${report.reference}`,
		`Reason: ${report.reason}`,
		stageLine(report),
		downloadLine(report),
		`Attempt: ${report.attempt}`,
		...section("Timings:", timings),
		...section("Error:", report.error ? [errorText(report.error)] : []),
		...section(
			"Module output:",
			report.output.map((line) => `  ${line}`),
		),
		"",
		...(report.version ? [`Version: ${report.version}`] : []),
		`Browser: ${report.userAgent}`,
		`Device: ${device.join(", ")}`,
	].join("\n");
};

export default formatBootReport;

import { withVersion } from "@ext/errorHandlers/client/components/ErrorDetails";
import traceCode from "@ext/loggers/diagnostics/logic/traceCode";
import { scrubText } from "@ext/loggers/redactSecrets";

const ISSUES_URL = "https://github.com/gram-ax/gramax/issues";

/** Field ids of `.github/ISSUE_TEMPLATE/bug_report.yaml`: renaming one there silently drops the value. */
const TEMPLATE = "bug_report.yaml";
const FIELD_LOGS = "logs";
const FIELD_TRACE_ID = "trace-id";

/** GitHub answers 414 past ~8 KB of url; cyrillic takes six characters once encoded. */
const MAX_ENCODED_LOGS = 6000;

const encodedLength = (text: string) => new URLSearchParams({ l: text }).toString().length - 2;

/** Keeps the head of the record: the top of a stack is what names the failure. */
const clip = (record: string): string => {
	if (encodedLength(record) <= MAX_ENCODED_LOGS) return record;
	let low = 0;
	let high = record.length;
	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if (encodedLength(record.slice(0, middle)) <= MAX_ENCODED_LOGS) low = middle;
		else high = middle - 1;
	}
	return `${record.slice(0, low)}\n… (truncated, the full record is under "Technical details" in the app)`;
};

export interface IssueDraft {
	/** The technical record the dialog is already showing — stack and all. */
	details?: string;
	/** The id of an uploaded recording, if the reader got one before opening the issue. */
	traceId?: string;
}

/** The description stays empty on purpose: a prefilled placeholder tends to get submitted as is. */
export const issueUrl = ({ details, traceId }: IssueDraft = {}): string => {
	const params = new URLSearchParams({ template: TEMPLATE });

	if (traceId) params.set(FIELD_TRACE_ID, traceCode(traceId));
	// Fenced: GitHub renders the field as markdown and would flatten the stack's indents.
	const record = scrubText(withVersion(details ?? "")).trim();
	if (record) params.set(FIELD_LOGS, `\`\`\`\n${clip(record)}\n\`\`\``);

	return `${ISSUES_URL}/new?${params.toString()}`;
};

export default issueUrl;

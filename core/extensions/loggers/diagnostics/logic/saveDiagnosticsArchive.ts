import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import getDiagnosticsSessionId from "@ext/loggers/diagnostics/logic/sessionId";
import { buildDiagnosticsArchive } from "@ext/loggers/diagnostics/logic/uploadDiagnostics";

/** The archive the receiver would have got, cleaned the same way, for the reader to attach to an issue themselves. */
const saveDiagnosticsArchive = async (): Promise<void> => {
	const sessionId = getDiagnosticsSessionId();
	downloadFile(await buildDiagnosticsArchive(sessionId), MimeTypes.zip, `gramax-logs-${sessionId}.zip`);
};

export default saveDiagnosticsArchive;

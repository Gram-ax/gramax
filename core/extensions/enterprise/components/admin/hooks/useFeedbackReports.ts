import type {
	CommentsReportItem,
	CommentThread,
	FeedbackKind,
	ProcessedChange,
	RatingsReportItem,
	ReportExportParams,
	ReportOptionsList,
	ReportOptionsPage,
	ReportOptionsQuery,
	ReportPage,
	ReportQuery,
} from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import { GesError, type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import type { ProcessedFields } from "@ext/enterprise/feedback/types";
import { useCallback, useMemo, useState } from "react";

interface UseFeedbackReportsArgs {
	enterpriseService: EnterpriseService;
	token: string;
}

export interface FeedbackReports {
	getFeedbackRatingsReport: (query: ReportQuery) => Promise<ReportPage<RatingsReportItem> | null>;
	getFeedbackComments: (query: ReportQuery) => Promise<ReportPage<CommentsReportItem> | null>;
	/** The mark as GES set it; null when GES refused: the rows keep their mark. */
	setFeedbackProcessed: (change: ProcessedChange) => Promise<ProcessedFields | null>;
	/** False when GES refused: the discussion stays as it was. */
	deleteFeedbackComment: (id: string) => Promise<boolean>;
	/** False when GES refused: the vote stays as it was. */
	deleteFeedbackRating: (id: string) => Promise<boolean>;
	/** Throws: the export shows its own error. */
	exportFeedbackReport: (kind: FeedbackKind, params: ReportExportParams, signal?: AbortSignal) => Promise<Blob>;
	/** Null when the discussion is gone. */
	getFeedbackCommentThread: (messageId: string) => Promise<CommentThread | null>;
	getFeedbackReportOptions: (list: ReportOptionsList, query: ReportOptionsQuery) => Promise<ReportOptionsPage | null>;
	/** The last failed report call; the report pages show it in place of the report, the module page does not. */
	reportError: GesErrorCode | null;
	clearReportError: () => void;
}

/** What GES answered, or null when it refused: a refused change leaves the report on the screen. */
const answerQuietly = async <T>(change: () => Promise<T>): Promise<T | null> => {
	try {
		return await change();
	} catch (e) {
		if (!(e instanceof GesError)) throw e;
		return null;
	}
};

export const useFeedbackReports = ({ enterpriseService, token }: UseFeedbackReportsArgs): FeedbackReports => {
	const [reportError, setReportError] = useState<GesErrorCode | null>(null);
	const clearReportError = useCallback(() => setReportError(null), []);
	const calls = useMemo(() => {
		// A change GES refused: false, and the report stays on the screen for whoever changed to say so.
		const quietly = async (change: () => Promise<void>): Promise<boolean> =>
			(await answerQuietly(async () => {
				await change();
				return true;
			})) ?? false;
		const report = async <T>(load: () => Promise<T>, gone?: GesErrorCode): Promise<T | null> => {
			try {
				return await load();
			} catch (e) {
				const code = toGesErrorCode(e);
				if (code !== gone) setReportError(code);
				return null;
			}
		};
		return {
			getFeedbackRatingsReport: (query: ReportQuery) =>
				report(() => enterpriseService.getFeedbackRatingsReport(token, query)),
			getFeedbackComments: (query: ReportQuery) =>
				report(() => enterpriseService.getFeedbackComments(token, query)),
			// A mark that did not save leaves the report on the screen: the mark itself says it was not saved.
			setFeedbackProcessed: (change: ProcessedChange) =>
				answerQuietly(() => enterpriseService.setFeedbackProcessed(token, change)),
			// A deletion that did not go leaves the report on the screen, as a mark does: whoever deleted says so.
			deleteFeedbackComment: (id: string) => quietly(() => enterpriseService.deleteFeedbackComment(token, id)),
			deleteFeedbackRating: (id: string) => quietly(() => enterpriseService.deleteFeedbackRating(token, id)),
			exportFeedbackReport: (kind: FeedbackKind, params: ReportExportParams, signal?: AbortSignal) =>
				enterpriseService.exportFeedbackReport(token, kind, params, signal),
			getFeedbackCommentThread: (messageId: string) =>
				report(() => enterpriseService.getFeedbackCommentThread(token, messageId), "not-found"),
			getFeedbackReportOptions: (list: ReportOptionsList, query: ReportOptionsQuery) =>
				report(() => enterpriseService.getFeedbackReportOptions(token, list, query)),
		};
	}, [enterpriseService, token]);
	return { ...calls, reportError, clearReportError };
};

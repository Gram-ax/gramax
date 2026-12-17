import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { RatingsReportItem } from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";
import { useMemo } from "react";
import { FeedbackReport } from "../FeedbackReport";
import { RatingSheet } from "./RatingSheet";
import { createRatingsColumns } from "./ratingsColumns";

const FeedbackRatingsComponent = () => {
	const { getFeedbackRatingsReport, deleteFeedbackRating } = useSettings();
	const columns = useMemo(createRatingsColumns, []);

	return (
		<FeedbackReport<RatingsReportItem>
			columns={columns}
			deleteRow={deleteFeedbackRating}
			kind="ratings"
			load={getFeedbackRatingsReport}
			page={Page.FEEDBACK_RATINGS}
			renderSheet={(sheet) => <RatingSheet {...sheet} />}
			searchPlaceholder={t("enterprise.admin.feedback.report.filters.search-ratings")}
		/>
	);
};

export default FeedbackRatingsComponent;

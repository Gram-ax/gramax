import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { FloatingAlert } from "@ext/enterprise/components/admin/ui-kit/FloatingAlert";
import { GesErrorAlert } from "@ext/enterprise/components/admin/ui-kit/GesErrorAlert";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import type { GesCloudApi, ResumeSubscriptionResult } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { Button, LoadingButtonTemplate } from "@ui-kit/Button";
import { useState } from "react";

interface ResumeSubscriptionButtonProps {
	gesCloudApi: GesCloudApi;
	onResumed: () => void;
}

export const ResumeSubscriptionButton = ({ gesCloudApi, onResumed }: ResumeSubscriptionButtonProps) => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const [isResuming, setIsResuming] = useState(false);
	const [error, setError] = useState<GesErrorCode | null>(null);
	const [rejection, setRejection] = useState<Exclude<ResumeSubscriptionResult, "resumed"> | null>(null);
	const text = t("enterprise-cloud.org-settings.billing.tariff.resume");

	const resume = async () => {
		setIsResuming(true);
		setError(null);
		setRejection(null);
		try {
			const result = await gesCloudApi.resumeSubscription();
			if (result === "resumed") onResumed();
			else setRejection(result);
		} catch (e) {
			setError(toGesErrorCode(e));
		} finally {
			setIsResuming(false);
		}
	};

	return (
		<>
			<GesErrorAlert code={error} serverUrl={gesCloudUrl} />
			<FloatingAlert
				message={rejection && t(`enterprise-cloud.org-settings.billing.tariff.resume-error.${rejection}`)}
				show={Boolean(rejection)}
				title={t("enterprise-cloud.org-settings.billing.tariff.resume-error.title")}
			/>
			{isResuming ? (
				<LoadingButtonTemplate text={text} variant="primary" />
			) : (
				<Button onClick={() => void resume()}>{text}</Button>
			)}
		</>
	);
};

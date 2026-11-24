import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { cn } from "@core-ui/utils/cn";
import { relocateToUrl } from "@ext/enterprise/components/SingInOut/hooks/useSignIn";
import completeGesCloudDesktopLogin from "@ext/enterprise-cloud/desktop/completeGesCloudDesktopLogin";
import {
	GesCloudApi,
	type GesCloudEmailCodeRejection,
	type GesCloudEmailCodeThrottleReason,
} from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@ui-kit/InputOTP";
import { useState } from "react";
import { type EmailCodeStatus, GesCloudEmailCodeStatus } from "./GesCloudEmailCodeStatus";
import { useCountdown } from "./useCountdown";

type VerifiedCode = GesCloudEmailCodeRejection | { resultType: "verified"; completeLogin: () => Promise<void> };

const toRejectedStatus = (rejection: GesCloudEmailCodeRejection): EmailCodeStatus => {
	if (rejection.reason === "invalidCode") return { name: "invalidCode", attemptsLeft: rejection.attemptsLeft };
	if (rejection.reason === "gitMaintenance") return { name: "gitMaintenance" };
	return { name: "codeExpired" };
};

const getCooldownAfterSentCode = (throttleReason: GesCloudEmailCodeThrottleReason, retryAfterSeconds: number) =>
	throttleReason === "sendLimitReached" ? 0 : retryAfterSeconds;

interface GesCloudEmailCodeVerifyProps {
	gesCloudUrl: string;
	email: string;
	codeLength: number;
	retryAfterSeconds: number;
	throttleReason: GesCloudEmailCodeThrottleReason;
	onBack: () => void;
}

export const GesCloudEmailCodeVerify = ({
	gesCloudUrl,
	email,
	codeLength,
	retryAfterSeconds,
	throttleReason,
	onBack,
}: GesCloudEmailCodeVerifyProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const router = useRouter();
	const { environment } = usePlatform();
	const [code, setCode] = useState("");
	const [status, setStatus] = useState<EmailCodeStatus>({ name: "idle" });
	const [isResending, setIsResending] = useState(false);
	const [cooldownSeconds, setCooldownSeconds] = useCountdown(
		getCooldownAfterSentCode(throttleReason, retryAfterSeconds),
	);
	const [isSendLimitReached, setIsSendLimitReached] = useState(false);

	const verifyOnDesktop = async (value: string): Promise<VerifiedCode> => {
		const result = await new GesCloudApi(gesCloudUrl).verifyEmailCode({ email, code: value, client: "desktop" });
		if (result.resultType === "rejected") return result;
		return {
			resultType: "verified",
			completeLogin: () => completeGesCloudDesktopLogin(result.oneTimeCode, apiUrlCreator, router, gesCloudUrl),
		};
	};

	const verifyOnWeb = async (value: string): Promise<VerifiedCode> => {
		const result = await new GesCloudApi(gesCloudUrl).verifyEmailCode({
			email,
			code: value,
			client: "web",
			from: window.location.href,
		});
		if (result.resultType === "rejected") return result;
		return { resultType: "verified", completeLogin: async () => relocateToUrl(result.redirectUrl) };
	};

	const verifyCode = async (value: string) => {
		setStatus({ name: "verifying" });

		let verified: VerifiedCode;
		try {
			verified = environment === "tauri" ? await verifyOnDesktop(value) : await verifyOnWeb(value);
		} catch {
			setCode("");
			setStatus({ name: "verifyFailed" });
			return;
		}

		if (verified.resultType === "rejected") {
			setCode("");
			setStatus(toRejectedStatus(verified));
			return;
		}

		try {
			await FetchService.fetch(apiUrlCreator.getEnableCloudUrl());
			await verified.completeLogin();
		} catch {
			setStatus({ name: "loginNotCompleted" });
		}
	};

	const resendCode = async () => {
		setIsResending(true);
		try {
			const result = await new GesCloudApi(gesCloudUrl).sendEmailCode(email);
			if (result.resultType === "sent") {
				setCode("");
				setStatus({ name: "idle" });
				setIsSendLimitReached(false);
				setCooldownSeconds(getCooldownAfterSentCode(result.throttleReason, result.retryAfterSeconds));
			} else if (result.reason === "invalidEmail") setStatus({ name: "resendFailed" });
			else {
				setIsSendLimitReached(result.reason === "sendLimitReached");
				setCooldownSeconds(result.retryAfterSeconds);
			}
		} catch {
			setStatus({ name: "resendFailed" });
		} finally {
			setIsResending(false);
		}
	};

	const onCodeChange = (value: string) => {
		setCode(value);
		setStatus({ name: "idle" });
		if (value.length === codeLength) void verifyCode(value);
	};

	const isVerifying = status.name === "verifying";
	const isInvalid = status.name === "invalidCode";
	const slotClassName = cn(isInvalid && "border-status-error-primary-border");
	const firstGroupLength = Math.ceil(codeLength / 2);
	const renderSlots = (from: number, to: number) =>
		Array.from({ length: to - from }, (_, offset) => from + offset).map((index) => (
			<InputOTPSlot className={slotClassName} index={index} key={index} />
		));

	return (
		<div className="flex flex-col items-center gap-4 text-center">
			<Icon className="text-muted" icon="mail" size="xl" />
			<div className="flex flex-col items-center gap-1">
				<h2 className="text-lg font-semibold">{t("enterprise-cloud-guest.email-code.checkEmail")}</h2>
				<p className="text-sm text-muted">
					{t("enterprise-cloud-guest.email-code.codeSentTo").replace("{length}", String(codeLength))}{" "}
					<span className="font-medium text-primary-fg">{email}</span>
				</p>
				<p className="text-sm text-muted">{t("enterprise-cloud-guest.email-code.spamHint")}</p>
			</div>
			<InputOTP
				aria-label={t("enterprise-cloud-guest.email-code.codeLabel")}
				autoComplete="one-time-code"
				autoFocus
				data-qa="ges-cloud-email-code-code"
				disabled={isVerifying || status.name === "loginNotCompleted"}
				maxLength={codeLength}
				onChange={onCodeChange}
				pasteTransformer={(pasted) => pasted.replace(/\D/g, "")}
				value={code}
			>
				<InputOTPGroup>{renderSlots(0, firstGroupLength)}</InputOTPGroup>
				<InputOTPSeparator />
				<InputOTPGroup>{renderSlots(firstGroupLength, codeLength)}</InputOTPGroup>
			</InputOTP>
			<GesCloudEmailCodeStatus
				cooldownSeconds={cooldownSeconds}
				isResending={isResending}
				onResend={resendCode}
				onStartOver={onBack}
				status={status}
			/>
			{isSendLimitReached && cooldownSeconds > 0 && (
				<p className="text-sm text-muted">{t("enterprise-cloud-guest.email-code.sendLimitReached")}</p>
			)}
			<Button disabled={isVerifying} onClick={onBack} type="button" variant="text">
				{t("enterprise-cloud-guest.buttons.back")}
			</Button>
		</div>
	);
};

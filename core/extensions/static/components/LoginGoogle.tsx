import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import createChildWindow from "@core-ui/ChildWindow/createChildWindow";
import CloudStateService from "@core-ui/ContextServices/CloudState";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { cn } from "@core-ui/utils/cn";
import { waitForTempToken } from "@ext/git/actions/Source/tempToken";
import t from "@ext/localization/locale/translate";
import CodeBlock from "@ext/markdown/elements/codeBlockLowlight/render/component/CodeBlock";
import CloudModalBody from "@ext/static/components/CloudModalBody";
import CloudApi from "@ext/static/logic/CloudApi";
import { Button } from "@ui-kit/Button";
import { FormFooter, FormHeader } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";
import { useState } from "react";

const GRAMAX_CLOUD_NAME = "Gramax Cloud";

const ButtonLink = ({ onLogin, className }: { onLogin: () => void; className?: string }) => {
	const [isLoading, setIsLoading] = useState(false);
	const page = PageDataContextService.value;
	const cloudServiceUrl = page.conf.cloudServiceUrl;
	const [cloudAPi] = useState(() => new CloudApi(cloudServiceUrl));
	const redirectUrl = `${page?.domain}${page?.conf.basePath ?? ""}`;
	const { isTauri } = usePlatform();

	const onClick = async () => {
		const login = async (query: string) => {
			await cloudAPi.signIn(query);
			onLogin?.();
			setIsLoading(false);
		};
		setIsLoading(true);

		void createChildWindow(
			cloudAPi.getOauthUrl("google", redirectUrl),
			450,
			500,
			cloudAPi.getLoginSuccessUrl(),
			(location) => {
				void login(location.search);
			},
		);

		if (!isTauri) {
			void login(await waitForTempToken());
		}
	};

	return (
		<Button className={cn("w-full [&_svg]:fill-primary-bg [&_.spinner]:text-justify", className)} onClick={onClick}>
			{isLoading ? <SpinnerLoader height={16} lineWidth={1.5} width={16} /> : <Icon icon="google-icon" />}
			{`${t("login-with")} Google`}
		</Button>
	);
};

interface LoginGoogleProps {
	onLogin?: () => void;
}

const LoginGoogle = ({ onLogin }: LoginGoogleProps) => {
	const cloudUrl = CloudStateService.value.cloudUrl;
	return (
		<>
			<FormHeader
				description={t("cloud.login-modal.description")}
				icon="lock-keyhole"
				title={t("cloud.login-modal.title")}
			/>
			<CloudModalBody>
				<p>
					<strong>{GRAMAX_CLOUD_NAME}</strong> — {t("cloud.login-modal.definition")}:
				</p>
				<CodeBlock>{cloudUrl}</CodeBlock>
				<p>{t("cloud.login-modal.account-info")}</p>
			</CloudModalBody>
			<FormFooter primaryButton={<ButtonLink onLogin={onLogin} />} />
		</>
	);
};

export default LoginGoogle;

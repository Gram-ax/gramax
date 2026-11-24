import t from "@ext/localization/locale/translate";
import {
	PageState,
	PageStateAction,
	PageStateButtonGroup,
	PageStateDescription,
	PageStateFeatureIcon,
	PageStateTitle,
} from "@ui-kit/PageState";

export const ContinueInBrowser = ({ onContinue }: { onContinue: () => void }) => {
	return (
		<div className="flex h-full w-full items-center justify-center p-4">
			<PageState>
				<PageStateFeatureIcon className="text-status-neutral" icon="laptop" />
				<PageStateTitle>{t("app.continue-in-browser.title")}</PageStateTitle>
				<PageStateDescription>{t("app.continue-in-browser.description")}</PageStateDescription>
				<PageStateButtonGroup>
					<PageStateAction onClick={onContinue}>{t("app.continue-in-browser.action")}</PageStateAction>
				</PageStateButtonGroup>
			</PageState>
		</div>
	);
};

export default ContinueInBrowser;

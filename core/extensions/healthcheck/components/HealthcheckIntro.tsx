import PureLink, { LinkTheme } from "@components/Atoms/PureLink";
import { useUiLanguage } from "@core-ui/ContextServices/Language";
import t from "@ext/localization/locale/translate";

const HealthcheckIntro = () => {
	const docsUrl =
		useUiLanguage() === "ru"
			? "https://gram.ax/resources/docs/catalog/error-check"
			: "https://gram.ax/resources/docs/en/catalog/error-check";

	return (
		<p className="text-xs text-muted">
			{t("check-intro")}{" "}
			<PureLink href={docsUrl} linkTheme={LinkTheme.DEFAULT} target="_blank">
				{t("more")}
			</PureLink>
		</p>
	);
};

export default HealthcheckIntro;

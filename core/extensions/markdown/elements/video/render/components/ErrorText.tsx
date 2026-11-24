import Anchor from "@components/controls/Anchor";
import t from "@ext/localization/locale/translate";

const ErrorText = () => {
	return (
		<ul>
			<li>{t("editor.video.error.none")}</li>
			<li>
				{t("editor.video.error.none-2")}
				<Anchor href={t("editor.video.docs-page")}>{t("editor.video.error.none-2-link")}</Anchor>.
			</li>
		</ul>
	);
};

export default ErrorText;

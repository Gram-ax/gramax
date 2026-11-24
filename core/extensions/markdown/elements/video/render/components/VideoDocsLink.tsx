import t from "@ext/localization/locale/translate";
import { TextLink } from "@ui-kit/TextLink";

const VideoDocsLink = () => (
	<TextLink href={t("editor.video.docs-url")} rel="noopener noreferrer" target="_blank">
		{t("editor.video.docs-link")}
	</TextLink>
);

export default VideoDocsLink;

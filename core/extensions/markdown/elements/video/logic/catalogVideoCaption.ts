import Path from "@core/FileProvider/Path/Path";
import t from "@ext/localization/locale/translate";

const catalogVideoCaption = (path: string): string => `${t("editor.video.name")}: ${new Path(path).nameWithExtension}`;

export default catalogVideoCaption;

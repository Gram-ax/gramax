import { getExecutingEnvironment } from "@app/resolveModule/env";
import Anchor from "@components/controls/Anchor";
import safeDecode from "@core/utils/safeDecode";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import t from "@ext/localization/locale/translate";
import { openFilePreview } from "@ext/markdown/elements/file/edit/logic/openFilePreview";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";
import { toast } from "@ui-kit/Toast";
import type { MouseEvent, ReactNode } from "react";
import Path from "../../../../../../logic/FileProvider/Path/Path";
import { downloadFile } from "../../../../../../ui-logic/downloadResource";

// A portal holds no video whole in its memory, nor would a reader's tab: the browser saves it as it arrives.
const servesVideosByRanges = () => getExecutingEnvironment() === "docportal";

// Its first byte is asked first, which waits for the portal to have the file: a link the browser cannot save would
// show only its own «Failed».
const saveFrom = async (url: string, path: Path, onError: () => void) => {
	const answer = await fetch(url, { headers: { Range: "bytes=0-0" } }).catch(() => null);
	await answer?.body?.cancel();
	if (!answer?.ok) return onError();
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = safeDecode(path.nameWithExtension);
	anchor.click();
};

interface LinkProps {
	resourcePath: string;
	isFile: boolean;
	children: ReactNode;
}

const Link = (props: LinkProps) => {
	const { isFile, resourcePath, ...otherProps } = props;
	// The article holding the link, a fragment of another catalog too, is where the file lies.
	const resources = ResourceService.value;

	if (!isFile) return <Anchor href={null} {...otherProps} resourcePath={resourcePath} />;

	const onClickHandler = async (event: MouseEvent<HTMLButtonElement>) => {
		event.preventDefault();
		event.stopPropagation();

		const path = new Path(resourcePath);
		const onError = () => {
			toast(t("file-not-found"), {
				status: "error",
				icon: "triangle-alert",
				description: t("file-download-error-message"),
				size: "lg",
			});
		};
		if (servesVideosByRanges() && isVideoPath(path))
			return saveFrom(resources.videoDownloadUrl(path.value), path, onError);

		const { buffer, error } = await resources.loadResource(path.value);
		if (error || !buffer) return onError();

		const download = () =>
			downloadFile(
				buffer,
				MimeTypes[path.extension] ?? path.extension,
				decodeURIComponent(path.nameWithExtension),
			);
		openFilePreview(buffer, path, { onError, downloadResource: download });
	};

	return (
		<button className="link" onClick={onClickHandler} type="button">
			{otherProps.children}
		</button>
	);
};

export default Link;

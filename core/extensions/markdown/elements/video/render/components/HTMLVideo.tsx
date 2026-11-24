import { getExecutingEnvironment } from "@app/resolveModule/env";
import catalogVideoCaption from "@ext/markdown/elements/video/logic/catalogVideoCaption";
import isCatalogVideoPath, { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import RenderVideo from "@ext/markdown/elements/video/render/components/RenderVideo";
import type HTMLComponents from "../../../../core/render/components/getComponents/HTMLComponents";

export interface HTMLVideoProps {
	path?: string;
	title?: string;
	cover?: string | null;
	noEm?: boolean;
}

const renderCover = getExecutingEnvironment() === "docportal";

const HTMLVideo = (html: HTMLComponents) => (props: HTMLVideoProps) => {
	const isCatalogFile = isCatalogVideoPath(props.path);
	return (
		<div data-component="video">
			{isCatalogFile && renderCover && isCatalogCoverPath(props.cover) && (
				<img alt="" data-component="image" src={html.getApiArticleResource(props.cover)} />
			)}
			{isCatalogFile ? <p>{catalogVideoCaption(props.path)}</p> : <RenderVideo url={props.path} />}
			{props.title && !props.noEm && <em>{props.title}</em>}
		</div>
	);
};

export default HTMLVideo;

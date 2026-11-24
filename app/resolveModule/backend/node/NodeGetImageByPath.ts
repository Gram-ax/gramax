import {
	type GetImageByPathOptions,
	type GetImageByPathResult,
	NodeImageProcessor,
} from "@ext/markdown/elements/image/export/NodeImageProcessor";

const NodeGetImageByPath = (options: GetImageByPathOptions): Promise<GetImageByPathResult> => {
	return NodeImageProcessor.getImageByPath(options);
};

export default NodeGetImageByPath;

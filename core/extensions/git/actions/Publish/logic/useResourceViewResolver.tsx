import { usePlatform } from "@core-ui/hooks/usePlatform";
import { OpenUnknownFile } from "@ext/git/actions/Publish/components/OpenUnknownFile";
import type { ResourceType } from "@ext/git/actions/Publish/logic/ExactResourceViewWithContent";
import DiagramData from "@ext/markdown/elements/diagrams/component/DiagramData";
import { getDiagramTypeByExtension } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import Image from "@ext/markdown/elements/image/render/components/Image";
import type { DiffFilePaths } from "@ext/VersionControl/model/Diff";
import { useMemo, useState } from "react";

const DiffImage = ({
	src,
	hasParentPath,
	resourcePath,
}: {
	src: string;
	hasParentPath: boolean;
	resourcePath: string;
}) => {
	const { isTauri } = usePlatform();
	const [decodeFailed, setDecodeFailed] = useState(false);
	return (
		<div
			className="w-full"
			onErrorCapture={(event) => {
				if (event.target instanceof HTMLImageElement) setDecodeFailed(true);
			}}
			onLoadCapture={(event) => {
				if (event.target instanceof HTMLImageElement) setDecodeFailed(false);
			}}
		>
			<Image hasParentPath={hasParentPath} marginBottom="0px" src={src} />
			{decodeFailed && isTauri && (
				<div className="my-2 flex justify-center">
					<OpenUnknownFile resourcePath={resourcePath} />
				</div>
			)}
		</div>
	);
};

interface ResourceViewResolverProps {
	type: ResourceType;

	src: string;
	oldSrc: string;

	extension: string;
	parentPath: DiffFilePaths;
	filePath: DiffFilePaths;

	isDeleteOrAdded: boolean;
	canOpenWorkingTree: boolean;
}

export const useResourceViewResolver = (props: ResourceViewResolverProps) => {
	const { type, src, oldSrc, extension, parentPath, filePath, isDeleteOrAdded, canOpenWorkingTree } = props;

	return useMemo(() => {
		const maybeDiagramType = getDiagramTypeByExtension(extension);
		let element: JSX.Element = null;
		let oldElement: JSX.Element = null;

		if (type === "image") {
			const currentSrc = parentPath?.path ? src : filePath.path;
			element = canOpenWorkingTree ? (
				<DiffImage
					hasParentPath={!!parentPath?.path}
					key={filePath.path}
					resourcePath={filePath.path}
					src={currentSrc}
				/>
			) : (
				<Image hasParentPath={!!parentPath?.path} marginBottom="0px" src={currentSrc} />
			);
			oldElement = isDeleteOrAdded ? null : (
				<Image
					hasParentPath={!!parentPath?.oldPath}
					marginBottom={"0px"}
					src={parentPath?.oldPath ? oldSrc : filePath.oldPath}
				/>
			);
		} else if (type === "diagram") {
			element = <DiagramData diagramName={maybeDiagramType} src={src} />;
			oldElement = isDeleteOrAdded ? null : <DiagramData diagramName={maybeDiagramType} src={oldSrc} />;
		}

		return { element, oldElement };
	}, [type, src, oldSrc, extension, parentPath, filePath, isDeleteOrAdded, canOpenWorkingTree]);
};

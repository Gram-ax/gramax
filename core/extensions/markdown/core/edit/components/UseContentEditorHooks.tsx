import { ResourceServiceContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import { deleteMarkFiles, deleteNodeFiles } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import type { Mark } from "@tiptap/pm/model";
import type { Node } from "prosemirror-model";
import { useCallback, useContext } from "react";

const useContentEditorHooks = () => {
	const resourceService = useContext(ResourceServiceContext);

	const onDeleteNodes = useCallback(
		(nodes: Node[]): void => {
			deleteNodeFiles(nodes, resourceService);
		},
		[resourceService],
	);

	const onDeleteMarks = useCallback(
		(marks: Mark[]): void => {
			deleteMarkFiles(marks, resourceService);
		},
		[resourceService],
	);

	const onAddMarks = useCallback((): void => {}, []);

	return { onDeleteNodes, onDeleteMarks, onAddMarks };
};

export default useContentEditorHooks;

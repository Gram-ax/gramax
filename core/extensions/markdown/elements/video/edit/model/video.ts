import isInsidePlayer from "@ext/markdown/elements/video/edit/logic/isInsidePlayer";
import videoUploads, { cancelVideoUploads } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import videoSchema from "@ext/markdown/elements/video/edit/model/videoSchema";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import EditVideo from "../components/Video";

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		video: {
			setVideo: () => ReturnType;
			updateVideo: (attrs: { title: string; path: string }) => ReturnType;
		};
	}
}

const renderVideo = ReactNodeViewRenderer(EditVideo, {
	// Tiptap re-renders a node view only for a new node; an upload reaches its block as a decoration.
	update: ({ updateProps }) => {
		updateProps();
		return true;
	},
});

const Video = Node.create({
	...getExtensionOptions({ schema: videoSchema, name: "video" }),

	parseHTML() {
		return [{ tag: "video-react-component" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["video-react-component", mergeAttributes(HTMLAttributes)];
	},

	addNodeView() {
		return (props) => {
			const nodeView = renderVideo(props);
			const stopEvent = nodeView.stopEvent?.bind(nodeView);
			// ProseMirror would select the node on a press in the player and cancel the release: WebKit's controls go dead.
			nodeView.stopEvent = (event: Event) => {
				const stopped = Boolean(stopEvent?.(event));
				return stopped || (event.type === "mousedown" && isInsidePlayer(event.target));
			};
			return nodeView;
		};
	},

	addProseMirrorPlugins() {
		return [videoUploads()];
	},

	onDestroy() {
		cancelVideoUploads(this.editor.state);
	},

	addCommands() {
		return {
			setVideo:
				() =>
				({ commands }) => {
					return commands.insertContent({ type: this.name, attrs: { title: "", path: "" } });
				},
			updateVideo:
				({ title, path }: { title: string; path: string }) =>
				({ commands }) => {
					return commands.updateAttributes(this.type, { title, path });
				},
		};
	},
});

export default Video;

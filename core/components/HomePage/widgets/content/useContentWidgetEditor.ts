import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import t from "@ext/localization/locale/translate";
import createImages from "@ext/markdown/elements/image/edit/logic/createImages";
import imageHandlePaste from "@ext/markdown/elements/image/edit/logic/imageHandlePaste";
import { Placeholder } from "@ext/markdown/elements/placeholder/placeholder";
import useEditorContext from "@ext/markdown/elementsUtils/editorContext/useEditorContext";
import type { ContentNode, ContentWidgetLayoutItem, ContentWidgetProps } from "@ext/workspace/WorkspaceConfig";
import { useEditor } from "@tiptap/react";
import { useEffect, useLayoutEffect, useRef } from "react";
import type { WidgetEdit } from "../widgetEdit";
import { getContentExtensions, trailingParagraph } from "./contentExtensions";
import { CONTENT_FILE_NAME, contentArticleProps } from "./contentFile";
import { reportWidgetResourceError } from "./reportWidgetResourceError";
import { useTextBlockEditor } from "./TextBlockEditorContext";
import { useContentClick } from "./useContentClick";

const withoutClipboardResources = (html: string) => {
	const template = document.createElement("template");
	template.innerHTML = html;
	template.content
		.querySelectorAll(
			"img, picture, svg, video, image-react-component, inline-image-react-component, gallery-react-component, " +
				"video-react-component, icon-react-component, diagrams-react-component, drawio-react-component, openapi-react-component",
		)
		.forEach((element) => element.remove());
	template.content.querySelectorAll("gr-file").forEach((element) => element.replaceWith(...element.childNodes));
	return template.innerHTML;
};

const contentContext = { noWrite: true, hasTitle: false, articleProps: contentArticleProps };
export const useContentWidgetEditor = ({
	widget,
	edit,
	allowResources,
}: {
	widget: ContentWidgetLayoutItem;
	edit?: WidgetEdit<ContentWidgetProps>;
	allowResources: boolean;
}) => {
	const articleRef = ArticleRefService.value;
	const resourceService = ResourceService.value;
	const { setEditor } = useTextBlockEditor();
	const lastValue = useRef(widget.props.document);
	const containerRef = useRef<HTMLDivElement>(null);
	const onClick = useContentClick(Boolean(edit));
	const editable = Boolean(edit);
	const editor = useEditor({
		injectCSS: false,
		enableContentCheck: true,
		extensions: [
			...getContentExtensions(allowResources),
			Placeholder.configure({ placeholder: t("widget-content-placeholder") }),
			...(editable ? [trailingParagraph] : []),
		],
		content: widget.props.document,
		editable,
		onUpdate: ({ editor }) => {
			if (!editor.isEditable) return;
			const document = editor.getJSON() as ContentNode;
			lastValue.current = document;
			edit?.update({ document });
		},
		editorProps: {
			attributes: {
				class: "min-h-20 min-w-0 max-w-full p-[10px] outline-hidden [overflow-wrap:anywhere] [&>*]:max-w-full [&_img]:max-w-full [&_video]:max-w-full [&_iframe]:max-w-full",
				role: "textbox",
				"aria-label": t("widget-content"),
				"aria-multiline": "true",
			},
			transformPastedHTML: allowResources ? undefined : withoutClipboardResources,
			handlePaste: (view, event, slice) => {
				if (!allowResources)
					return (
						Boolean(event.clipboardData?.files.length) &&
						!slice.content.textBetween(0, slice.content.size).trim()
					);
				return imageHandlePaste(
					view,
					event,
					CONTENT_FILE_NAME,
					resourceService,
					reportWidgetResourceError,
					createImages,
				);
			},
			handleDOMEvents: {
				click: (_view, event) => onClick(event),
				drop: (_view, event) => {
					if (allowResources || !event.dataTransfer?.files.length) return false;
					event.preventDefault();
					return true;
				},
			},
		},
	});
	useEditorContext(editor, contentContext);
	useEffect(() => {
		setEditor(editor);
		return () => setEditor(null);
	}, [editor, setEditor]);
	useLayoutEffect(() => {
		if (!editor || editor.isDestroyed || lastValue.current === widget.props.document) return;
		lastValue.current = widget.props.document;
		editor.commands.setContent(widget.props.document, { emitUpdate: false });
	}, [editor, widget.props.document]);
	return { editor, articleRef, containerRef };
};

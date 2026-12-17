import AnyMenuGroup from "@ext/markdown/core/edit/components/Menu/Groups/Any";
import HeadersMenuGroup from "@ext/markdown/core/edit/components/Menu/Groups/Headers";
import ListMenuGroup from "@ext/markdown/core/edit/components/Menu/Groups/List";
import TextMenuGroup from "@ext/markdown/core/edit/components/Menu/Groups/Text";
import type { Editor } from "@tiptap/core";
import { GlassToolbarSeparator } from "@ui-kit/GlassToolbar";
import { CONTENT_FILE_NAME } from "./contentFile";

export const ContentToolbar = ({
	editor,
	includeResources = true,
}: {
	editor?: Editor;
	includeResources?: boolean;
}) => (
	<>
		<HeadersMenuGroup editor={editor} />
		<GlassToolbarSeparator />
		<TextMenuGroup editor={editor} />
		<ListMenuGroup editor={editor} />
		<GlassToolbarSeparator />
		<AnyMenuGroup editor={editor} fileName={CONTENT_FILE_NAME} includeResources={includeResources} isSmallEditor />
	</>
);

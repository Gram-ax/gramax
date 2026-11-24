import type { Editor } from "@tiptap/core";
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

const Context = createContext<{ editor: Editor | null; setEditor: (editor: Editor | null) => void }>({
	editor: null,
	setEditor: () => {},
});

export const TextBlockEditorProvider = ({ children }: { children: ReactNode }) => {
	const [editor, setEditor] = useState<Editor | null>(null);
	const value = useMemo(() => ({ editor, setEditor }), [editor]);
	return <Context.Provider value={value}>{children}</Context.Provider>;
};
export const useTextBlockEditor = () => useContext(Context);

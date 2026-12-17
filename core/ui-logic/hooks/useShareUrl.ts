import { useEditorUrl } from "./useEditorUrl";

export const buildShareUrl = (editorUrl: string, path: string) =>
	`${editorUrl.replace(/\/$/, "")}/${path.replace(/^\/+/, "")}`;

export const useShareUrl = (path: string) => buildShareUrl(useEditorUrl(), path);

import type { ArticleConflictState } from "@app/commands/versionControl/mergeConflict/getArticleConflictState";
import { createContext, useContext } from "react";

export type ArticleConflict = {
	data: ArticleConflictState | null;
	refresh: () => Promise<unknown> | unknown;
};

export const ArticleConflictContext = createContext<ArticleConflict>({ data: null, refresh: async () => undefined });

export const useArticleConflict = () => useContext(ArticleConflictContext);

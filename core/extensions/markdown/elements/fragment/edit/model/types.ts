import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type { NamedScopeTitle, ScopeNotReady } from "@ext/articleProvider/logic/ArticleScopes";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import type { MaterialIdentity, MaterialReference } from "@ext/serach/Searcher";
import type { JSONContent } from "@tiptap/core";

export interface FragmentItemProps extends ProviderItemProps {
	description?: string;
	revision?: number;
}

export interface FragmentEditorProps {
	title: string;
	id: string;
}

/** Scope titles keep every language here: the parse is cached, and the text follows the UI language. */
export type FragmentError =
	| { reason: "not-found"; id: string; path: string }
	| { reason: "not-found-in-scopes"; id: string; scopes: NamedScopeTitle[]; path?: string }
	| { reason: "unknown-scope"; id: string; scope: string }
	| { reason: "unavailable"; id: string; scopes: NamedScopeTitle[] }
	| ({ reason: "scope-not-ready"; id: string } & ScopeNotReady)
	| { reason: "cycle"; id: string; path: string }
	| { reason: "failed"; path: string };

export interface FragmentRenderData extends FragmentEditorProps {
	content: JSONContent[] | null;
	path?: string;
	material?: MaterialIdentity;
	reference?: MaterialReference;
	articleProps?: ClientArticleProps;
	error?: FragmentError;
	/** Name of the catalog that owns the fragment: fragments nested in it are looked up there. */
	owner?: string;
	/** Owned by another catalog than the article's, so the article's catalog cannot edit it. */
	foreign?: boolean;
}

export interface FragmentReference {
	id: string;
	type?: string;
	branch?: string;
}

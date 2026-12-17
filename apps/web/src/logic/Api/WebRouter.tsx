import type Query from "@core/Api/Query";
import { parserQuery } from "@core/Api/Query";
import { type PushPathOptions, Router, type RouterRule, type SetUrlOptions } from "@core/Api/Router";
import Url from "@core-ui/ApiServices/Types/Url";
import { catalogOfPath, getStickyParams } from "@core-ui/utils/stickyQueryParams";
import { useRouter } from "wouter";
import { navigate } from "wouter/use-browser-location";
import useLocation from "./useLocation";

export default class WebRouter extends Router {
	private _route: string;

	private constructor(
		path: string,
		private _query: Query,
		private _setPath: (path: string, opts?: { replace?: boolean }) => void,
		rules: RouterRule[],
		private _basePath: string,
	) {
		super(rules);
		this._route = path.split("?", 1)[0];
	}

	get basePath(): string {
		return this._basePath;
	}

	get query(): Query {
		return this._query;
	}

	get path(): string {
		return this._route;
	}

	get hash(): string {
		return typeof window === "undefined" ? "" : encodeURI(window.location.hash ?? "");
	}

	pushQuery(query: Query) {
		this._setPath(Url.fromBasePath("", this._route, query).toString());
		return this;
	}

	async pushPath(path: string, query?: Query, options?: PushPathOptions) {
		const [, pathname, search = "", hash = ""] = /^([^?#]*)(\?[^#]*)?(#[\s\S]*)?$/.exec(path);
		const transformed = this._transform(pathname);
		const sticky = options?.keepSticky && !search ? getStickyParams(transformed, catalogOfPath(this._route)) : {};
		const targetPath = Url.fromBasePath("", transformed).pathname;
		const extraSearch = Url.from({ pathname: "", query: { ...sticky, ...query } }).toString();
		const targetSearch =
			search && extraSearch.length > 1
				? `${search}${search === "?" ? "" : "&"}${extraSearch.slice(1)}`
				: search || extraSearch;
		this._setPath(targetPath + targetSearch + hash, {
			replace: options?.replace,
		});
	}

	setUrl(url: Url, options?: SetUrlOptions): this {
		const target = options?.keepSticky
			? Url.from({
					...url,
					query: { ...getStickyParams(url.pathname, catalogOfPath(this._route)), ...url.query },
				})
			: url;
		this._setPath(this._transform(target.toString()));
		return this;
	}

	static use(rules: RouterRule[], setPath: (path: string, opts?: { replace?: boolean }) => void = navigate): Router {
		const [path, , query] = useLocation();
		const router = useRouter();
		return new WebRouter(path, parserQuery(query), setPath, rules, router.base);
	}
}

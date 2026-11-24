/** biome-ignore-all lint/complexity/noStaticOnlyClass: expected */
import type { RouterRule } from "@core/Api/Router";
import { navigate } from "wouter/use-browser-location";
import WebRouter from "../../../web/src/logic/Api/WebRouter";
import { getBasePath, prependBasePath } from "./basePath";

export default class DocportalRouter {
	static use(rules: RouterRule[]) {
		const router = WebRouter.use(rules, (path, opts) => navigate(prependBasePath(path), opts));
		return new Proxy(router, {
			get(target, prop, receiver) {
				if (prop === "basePath") return getBasePath();
				return Reflect.get(target, prop, receiver);
			},
		});
	}
}

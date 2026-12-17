import type Context from "@core/Context/Context";
import HiddenRules from "@core/FileStructue/Rules/HiddenRules/HiddenRule";
import ShowHomePageRules from "@core/FileStructue/Rules/ShowHomePageRule/ShowHomePageRule";
import type CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import LocalizationRules from "@ext/localization/core/events/LocalizationEvents";
import type Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import type RuleCollection from "@ext/rules/RuleCollection";
import type { ItemFilterOptions } from "@ext/rules/RuleCollection";
import SecurityRules from "@ext/security/logic/SecurityRules";

class RuleProvider {
	private _rules: RuleCollection[];

	constructor(
		ctx: Pick<Context, "user" | "contentLanguage">,
		nav?: Navigation,
		customArticlePresenter?: CustomArticlePresenter,
	) {
		this._rules = [
			new ShowHomePageRules(nav),
			new HiddenRules(nav, customArticlePresenter),
			new LocalizationRules(nav, ctx.contentLanguage, customArticlePresenter),
			new SecurityRules(ctx.user, nav, customArticlePresenter),
		];
	}

	getItemFilters(options?: ItemFilterOptions) {
		return this._rules.map((r) => r.getItemFilter(options));
	}
}

export default RuleProvider;

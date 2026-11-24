import type Context from "@core/Context/Context";
import type { ItemFilterOptions } from "@ext/rules/RuleCollection";
import RuleProvider from "@ext/rules/RuleProvider";

export const getSearchItemFilters = (ctx: Context, options?: ItemFilterOptions) => {
	const filters = new RuleProvider(ctx).getItemFilters(options);
	filters.push((article) => {
		for (let parent = article.parent; parent; parent = parent.parent) {
			if (parent.props.hidden === true) return false;
		}
		return true;
	});
	return filters;
};

import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import camelToKebabCase from "@core-ui/camelToKebabCase";
import multiLayoutSearcher from "@core-ui/languageConverter/multiLayoutSearcher";
import { useLucideModule } from "@dynamicImports/lucide-icons";
import type { IconEditorProps } from "@ext/markdown/elements/icon/edit/model/types";
import { useCallback, useMemo } from "react";
import { useIconCategories } from "./IconDataStore";

export const useBaseLucideIconList = () => {
	const awaitedIcons = useLucideModule();

	const result = useMemo(() => {
		const iconKeys = awaitedIcons ? Object.keys(awaitedIcons.icons) : [];
		return iconKeys.map((code) => {
			const kebabCode = camelToKebabCase(code);
			return {
				label: kebabCode,
				value: kebabCode as IconCode,
			};
		});
	}, [awaitedIcons]);

	return result;
};

export const useIconFilter = (customIconsList?: IconEditorProps[]) => {
	const categories = useIconCategories();

	const transliterationSearch = useCallback(
		(value: string, search: string): number => {
			const filterFunc = (input: string): number => {
				if (!input) return 1;

				const currentFilter = (text: string) => text.toLowerCase().includes(input.toLowerCase());

				if (currentFilter(value)) {
					return 1;
				}

				if (categories && !customIconsList?.some((icon) => icon.code === value)) {
					const iconCategories = categories[value];

					if (iconCategories) {
						const matchingCategory = iconCategories.find((c) => currentFilter(c));

						if (matchingCategory) {
							return 0.5;
						}
					}
				}

				return 0;
			};

			return multiLayoutSearcher<number>({
				sync: true,
				searcher: filterFunc,
			})(search);
		},
		[categories, customIconsList],
	);

	return transliterationSearch;
};

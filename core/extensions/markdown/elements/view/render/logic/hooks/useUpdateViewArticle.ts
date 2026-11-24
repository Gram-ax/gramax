import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { moveArticleProperty, saveArticleProperty } from "@ext/properties/logic/saveArticleProperties";
import { useCallback } from "react";

export const useUpdateViewArticle = () => {
	const apiUrlCreator = useApiUrlCreator();

	return useCallback(
		(articlePath: string, property: string, value: string, isDelete?: boolean, moveFrom?: string | null) => {
			if (moveFrom !== undefined) {
				void moveArticleProperty(
					apiUrlCreator,
					articlePath,
					property,
					moveFrom,
					isDelete || !value ? null : value,
				);
				return;
			}

			void saveArticleProperty(apiUrlCreator, articlePath, property, value, isDelete);
		},
		[apiUrlCreator],
	);
};

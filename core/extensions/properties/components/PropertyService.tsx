/** biome-ignore-all lint/complexity/noStaticOnlyClass: expected */
import useDeepStable from "@core-ui/hooks/useDeepStable";
import useWatch from "@core-ui/hooks/useWatch";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import combineProperties from "@ext/properties/logic/combineProperties";
import { type Property, SystemProperties } from "@ext/properties/models";
import {
	createContext,
	type Dispatch,
	type ReactElement,
	type SetStateAction,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

export type PropertyService = {
	properties: Map<string, Property>;
	articleProperties: Property[];
	setArticleProperties: Dispatch<SetStateAction<Property[]>>;
};

const PropertyContext = createContext<PropertyService>({
	properties: new Map(),
	articleProperties: [],
	setArticleProperties: () => {},
});

class PropertyServiceProvider {
	static Provider({ children }: { children: ReactElement | ReactElement[] }): ReactElement {
		const [articleProperties, setArticleProperties] = useState<Property[]>([]);
		const [properties, setProperties] = useState<Map<string, Property>>(new Map());

		const catalogProperties = useDeepStable(useCatalogPropsStore((state) => state.data?.properties));
		const templateProperties = useDeepStable(useArticlePropsStore((state) => state?.data?.templateProperties));
		const { articlePath, articleProps } = useArticlePropsStore(
			(state) => ({ articlePath: state?.data?.ref?.path, articleProps: state?.data?.properties }),
			"shallow",
		);

		useEffect(() => {
			setArticleProperties(combineProperties(articleProps, properties));
		}, [articlePath, articleProps]);

		useEffect(() => {
			setArticleProperties((currentProperties) => combineProperties(currentProperties, properties));
		}, [properties]);

		const updateProperties = useCallback(() => {
			const map = catalogProperties
				? new Map(catalogProperties.filter((prop) => !SystemProperties[prop.id]).map((prop) => [prop.id, prop]))
				: new Map();
			for (const property of templateProperties ?? []) {
				if (!SystemProperties[property.id]) map.set(property.id, property);
			}

			setProperties(map);
		}, [catalogProperties, templateProperties]);

		useWatch(() => {
			updateProperties();
		}, [updateProperties]);

		const value = useMemo(
			() => ({ properties, articleProperties, setArticleProperties }),
			[properties, articleProperties],
		);

		return <PropertyContext.Provider value={value}>{children}</PropertyContext.Provider>;
	}

	static get value(): PropertyService {
		const value = useContext(PropertyContext);
		return value;
	}
}

export default PropertyServiceProvider;

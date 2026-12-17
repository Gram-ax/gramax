import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { cn } from "@core-ui/utils/cn";
import ArticlePropertiesConflict from "@ext/git/core/GitConflict/components/ArticlePropertiesConflict";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { hasCatalogPropertyDispute } from "@ext/git/core/GitConflict/logic/articleSettings";
import t from "@ext/localization/locale/translate";
import { GroupHeader } from "@ext/navigation/article/render/GroupHeader";
import { ArticlePropertiesPopover } from "@ext/properties/components/ArticlePropertiesPopover/ArticlePropertiesPopover";
import { PropertyList } from "@ext/properties/components/Helpers/Properties";
import PropertyServiceProvider from "@ext/properties/components/PropertyService";
import combineProperties from "@ext/properties/logic/combineProperties";
import { usePropertyEditor } from "@ext/properties/logic/hooks/usePropertyEditor";
import { useUpdateArticleProperty } from "@ext/properties/logic/hooks/useUpdateArticleProperty";
import { filterPropertyList } from "@ext/properties/logic/utils/filterPropertyList";
import type { Property } from "@ext/properties/models";
import { IconButton } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useMemo } from "react";

interface ArticlePropertiesSectionContentProps {
	properties: Property[];
	catalogProperties: Map<string, Property>;
	isReadOnly: boolean;
	onSubmit: (id: string, value?: string) => void;
	onDelete: (id: string) => void;
	onEdit: (id: string) => void;
	className?: string;
}

export const ArticlePropertiesSectionContent = ({
	properties,
	catalogProperties,
	isReadOnly,
	onSubmit,
	onDelete,
	onEdit,
	className,
}: ArticlePropertiesSectionContentProps) => (
	<section className={cn("relative px-3", className)} data-testid="article-properties-section">
		<ArticlePropertiesConflict />
		<GroupHeader className="flex items-center gap-2 px-0">
			<Icon className="size-4 opacity-70 shrink-0" icon="rectangle-ellipsis" />
			<span className="opacity-70 uppercase">{t("properties.name")}</span>
			<ArticlePropertiesPopover
				catalogProperties={catalogProperties}
				isReadOnly={isReadOnly}
				onDelete={onDelete}
				onSubmit={onSubmit}
				properties={properties}
				trigger={
					<IconButton
						aria-label={t("properties.add")}
						className="ml-auto h-7"
						data-testid="catalog-properties"
						icon="plus"
						iconClassName="shrink-0"
						variant="text"
					/>
				}
			/>
		</GroupHeader>
		<PropertyList
			collapseValues
			isReadOnly={isReadOnly}
			onDelete={onDelete}
			onEdit={onEdit}
			onSubmit={onSubmit}
			properties={properties}
		/>
	</section>
);

interface ArticlePropertiesSectionData {
	properties: Property[];
	catalogProperties: Map<string, Property>;
	isReadOnly: boolean;
	onSubmit: (id: string, value?: string) => void;
	onDelete: (id: string) => void;
	onEdit: (id: string) => void;
	hasContent: boolean;
}

export const useArticlePropertiesSectionData = (): ArticlePropertiesSectionData => {
	const { articleProperties, setArticleProperties, properties } = PropertyServiceProvider.value;
	const { data: conflictData } = useArticleConflict();
	const hasSettingsDispute = hasCatalogPropertyDispute(conflictData?.disputes ?? []);
	const isCatalogReadOnly = PageDataContextService.value?.conf.isReadOnly;
	const { onSubmit, onDelete } = useUpdateArticleProperty({
		setProperties: setArticleProperties,
	});
	const isReadOnly = isCatalogReadOnly;

	const filteredProperties = useMemo(() => {
		return combineProperties(articleProperties, properties).filter((property) =>
			filterPropertyList(property, isReadOnly),
		);
	}, [articleProperties, isReadOnly, properties]);

	const onEdit = usePropertyEditor({ canAdd: true, catalogProperties: properties, properties: filteredProperties });

	return {
		properties: filteredProperties,
		catalogProperties: properties,
		isReadOnly,
		onSubmit,
		onDelete,
		onEdit,
		hasContent: !isReadOnly || !!filteredProperties.length || hasSettingsDispute,
	};
};

export const ArticlePropertiesSection = () => {
	const { hasContent, ...data } = useArticlePropertiesSectionData();

	if (!hasContent) return null;

	return (
		<ComponentVariantProvider variant="glass">
			<ArticlePropertiesSectionContent {...data} />
		</ComponentVariantProvider>
	);
};

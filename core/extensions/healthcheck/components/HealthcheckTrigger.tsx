import CatalogItem from "@components/Actions/CatalogItems/Base";
import Icon from "@components/Atoms/Icon";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import type { ComponentProps, ReactNode } from "react";
import type Healthcheck from "./Healthcheck";

/** Opens the catalog-wide «Проверка на ошибки» dialog from anywhere. */
export const openHealthcheckModal = (itemLinks: ItemLink[]) => {
	ModalToOpenService.setValue<ComponentProps<typeof Healthcheck>>(ModalToOpen.Healthcheck, {
		itemLinks,
		onClose: () => {
			ModalToOpenService.resetValue();
		},
	});
};

const HealthcheckTrigger = ({ itemLinks, children }: { itemLinks: ItemLink[]; children?: ReactNode }) => {
	const onSelect = () => openHealthcheckModal(itemLinks);
	return (
		<CatalogItem
			renderLabel={(Item) => {
				return (
					<Item onSelect={onSelect}>
						<Icon code="heart-pulse" />
						{t("check-errors")}
					</Item>
				);
			}}
		>
			{children}
		</CatalogItem>
	);
};

export default HealthcheckTrigger;

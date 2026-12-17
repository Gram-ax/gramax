import type { CatalogErrorGroupKey } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { listRules } from "@ext/healthcheck/logic/ruleList";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { SettingsSearchSection } from "@ext/settings/components/SettingsSearchSection";
import { SettingsWindow } from "@ui-kit/SettingsWindow";
import { useState } from "react";
import HealthcheckFindings from "./HealthcheckFindings";
import HealthcheckIntro from "./HealthcheckIntro";
import HealthcheckRuleList from "./HealthcheckRuleList";
import useHealthcheck from "./useHealthcheck";
import { useHealthcheckRuleSearch } from "./useHealthcheckRuleSearch";

interface HealthcheckProps {
	itemLinks: ItemLink[];
	onClose?: () => void;
}

/**
 * «Проверка на ошибки» of the whole catalog, laid out like the app settings: the rules in the sidebar, the findings
 * of the selected one on the right.
 */
const Healthcheck = ({ itemLinks, onClose }: HealthcheckProps) => {
	const [isOpen, setIsOpen] = useState(true);
	const { result, failed } = useHealthcheck();
	const [picked, setPicked] = useState<CatalogErrorGroupKey>(null);

	const rules = listRules(result);
	const selected = rules.find((rule) => rule.group === picked) ?? rules[0];
	const search = useHealthcheckRuleSearch(rules, setPicked);

	const onOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) onClose?.();
	};

	return (
		<SettingsWindow
			about={<HealthcheckIntro />}
			confirmationDialog={null}
			mainContent={
				search.isSearching ? (
					<SettingsSearchSection search={search} />
				) : (
					<HealthcheckFindings
						failed={failed}
						findings={(selected && result?.errors[selected.group]) ?? []}
						itemLinks={itemLinks}
						onGoToArticle={() => onOpenChange(false)}
						rule={selected}
					/>
				)
			}
			onClose={() => onOpenChange(false)}
			onDialogOpenChange={onOpenChange}
			open={isOpen}
			search={search}
			sidebarTabs={
				<HealthcheckRuleList
					onSelect={setPicked}
					rules={rules}
					selected={search.isSearching ? undefined : selected?.group}
				/>
			}
			title={t("healthcheck")}
		/>
	);
};

export default Healthcheck;

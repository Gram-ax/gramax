import type { CatalogErrorGroupKey } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { cn } from "@core-ui/utils/cn";
import { getGroupName } from "@ext/healthcheck/logic/groupLabels";
import type { RuleEntry, RuleState } from "@ext/healthcheck/logic/ruleList";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { useSettingsNavigate } from "@ext/settings/components/shared";
import { Icon, type IconCode } from "@ui-kit/Icon";
import {
	SidebarGroup,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuBadge,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@ui-kit/Sidebar";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

const sections: { state: RuleState; title: TranslationKey }[] = [
	{ state: "error", title: "check-group-errors" },
	{ state: "warning", title: "check-group-warnings" },
	{ state: "passed", title: "check-group-passed" },
	{ state: "running", title: "check-group-running" },
];

const stateIcons: Record<RuleState, { icon: IconCode; className: string }> = {
	error: { icon: "circle-x", className: "!text-status-error-fg" },
	warning: { icon: "circle-alert", className: "!text-status-warning-fg" },
	passed: { icon: "check", className: "!text-status-success-fg" },
	running: { icon: "loader-circle", className: "animate-spin !text-muted" },
};

const countColors: Partial<Record<RuleState, string>> = {
	error: "!text-status-error-fg",
	warning: "!text-status-warning-fg",
};

export const RuleStateIcon = ({ state }: { state: RuleState }) => (
	<Icon className={cn("shrink-0", stateIcons[state].className)} icon={stateIcons[state].icon} />
);

interface HealthcheckRuleListProps {
	rules: RuleEntry[];
	selected: CatalogErrorGroupKey | undefined;
	onSelect: (group: CatalogErrorGroupKey) => void;
}

/** The rules grouped by what they found, the most important group on top — the sidebar of the dialog. */
const HealthcheckRuleList = ({ rules, selected, onSelect }: HealthcheckRuleListProps) => {
	const navigate = useSettingsNavigate();
	return (
		<div className="flex flex-col gap-4">
			{sections.map((section) => {
				const sectionRules = rules.filter((rule) => rule.state === section.state);
				if (!sectionRules.length) return null;
				return (
					<SidebarGroup className="p-0" key={section.state}>
						<SidebarGroupLabel>
							<span>{t(section.title)}</span>
						</SidebarGroupLabel>
						<SidebarMenu className="gap-0.5">
							{sectionRules.map((rule) => (
								<SidebarMenuItem key={rule.group}>
									<SidebarMenuButton
										className={cn(rule.state === "running" && "text-muted")}
										data-qa={`healthcheck-rule-${rule.group}`}
										isActive={rule.group === selected}
										onClick={() => {
											onSelect(rule.group);
											navigate();
										}}
									>
										<RuleStateIcon state={rule.state} />
										<TextOverflowTooltip>{getGroupName(rule.group)}</TextOverflowTooltip>
									</SidebarMenuButton>
									{countColors[rule.state] && (
										<SidebarMenuBadge className={countColors[rule.state]}>
											{rule.count}
										</SidebarMenuBadge>
									)}
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroup>
				);
			})}
		</div>
	);
};

export default HealthcheckRuleList;

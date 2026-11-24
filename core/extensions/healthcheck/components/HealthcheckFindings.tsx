import { SectionContainer } from "@ext/catalog/actions/propsEditor/components/Sections/SectionContainer";
import { findArticleBreadcrumb } from "@ext/healthcheck/logic/findArticleBreadcrumb";
import { groupFindingsByArticle } from "@ext/healthcheck/logic/groupFindingsByArticle";
import { getGroupName, getGroupRule } from "@ext/healthcheck/logic/groupLabels";
import type { CatalogError } from "@ext/healthcheck/logic/Healthcheck";
import type { RuleEntry } from "@ext/healthcheck/logic/ruleList";
import t from "@ext/localization/locale/translate";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import SectionHeader from "@ext/settings/components/SectionHeader";
import type { ReactNode } from "react";
import HealthcheckFinding from "./HealthcheckFinding";
import { RuleStateIcon } from "./HealthcheckRuleList";

const Notice = ({ children }: { children: ReactNode }) => (
	<div className="flex flex-col items-center gap-2 py-16 text-sm text-muted">{children}</div>
);

interface HealthcheckFindingsProps {
	rule: RuleEntry | undefined;
	findings: CatalogError[];
	failed: boolean;
	itemLinks: ItemLink[];
	onGoToArticle: () => void;
}

/** What the selected rule found, one line per article — the section of the dialog, as in the app settings. */
const HealthcheckFindings = ({ rule, findings, failed, itemLinks, onGoToArticle }: HealthcheckFindingsProps) => {
	if (failed)
		return (
			<SectionContainer header={<SectionHeader title={t("healthcheck")} />}>
				<Notice>{t("check-catalog-failed")}</Notice>
			</SectionContainer>
		);
	if (!rule) return null;

	return (
		<SectionContainer
			header={<SectionHeader description={getGroupRule(rule.group)} title={getGroupName(rule.group)} />}
		>
			{rule.state === "running" && (
				<Notice>
					<RuleStateIcon state="running" />
					{t("check-group-running")}
				</Notice>
			)}
			{rule.state === "passed" && (
				<Notice>
					<RuleStateIcon state="passed" />
					{t("check-passed")}
				</Notice>
			)}
			{findings.length > 0 && (
				<ul className="m-0 list-none border-t border-secondary-border p-0" data-qa="healthcheck-findings">
					{groupFindingsByArticle(findings).map((article) => (
						<HealthcheckFinding
							article={article}
							breadcrumb={findArticleBreadcrumb(itemLinks, article.logicPath) ?? []}
							key={article.logicPath}
							onGoToArticle={onGoToArticle}
						/>
					))}
				</ul>
			)}
		</SectionContainer>
	);
};

export default HealthcheckFindings;

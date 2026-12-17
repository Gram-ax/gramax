import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import t, { getCurrentLanguage } from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import { Alert, AlertDescription, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import { ComponentStatusRow } from "./ComponentStatusRow";
import { useComponentStatus } from "./useComponentStatus";

export const ComponentStatusPage = ({ openLicense }: { openLicense: () => void }) => {
	const { snapshot, loading, failed, reload } = useComponentStatus();
	const docsLanguage = getCurrentLanguage() === "en" ? "en/" : "";
	if (!snapshot && loading) return <TabInitialLoader />;
	if (!snapshot)
		return (
			<Alert role="alert">
				<AlertTitle>{t("enterprise.admin.about.load-error")}</AlertTitle>
				<AlertDescription>
					<Button onClick={() => void reload()}>{t("try-again")}</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<div className="space-y-5">
			{failed && (
				<Alert role="alert">
					<AlertTitle>{t("enterprise.admin.about.refresh-error")}</AlertTitle>
				</Alert>
			)}
			{snapshot.warnings.map((warning) => (
				<Alert key={warning} role="alert">
					<AlertTitle>{t(`enterprise.admin.about.warnings.${warning}`)}</AlertTitle>
					{(warning === "license" || warning === "license-warning") && (
						<AlertDescription>
							<Button onClick={openLicense} variant="link">
								{t("enterprise.admin.about.open-license")}
							</Button>
						</AlertDescription>
					)}
				</Alert>
			))}
			<Table aria-label={t("enterprise.admin.about.components-label")} className="text-sm">
				<TableHeader className="bg-primary-bg [box-shadow:0_1px_0_0_hsl(var(--border))] [&_tr]:border-0">
					<TableRow className="hover:bg-transparent">
						<TableHead className="h-10 px-3 text-xs leading-4">
							{t("enterprise.admin.about.component")}
						</TableHead>
						<TableHead className="h-10 px-3 text-xs leading-4">
							{t("enterprise.admin.about.state")}
						</TableHead>
						<TableHead className="hidden h-10 px-3 text-right text-xs leading-4 sm:table-cell">
							{t("enterprise.admin.about.checked")}
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{snapshot.components.map((component) => (
						<ComponentStatusRow component={component} key={component.id} />
					))}
				</TableBody>
			</Table>
			<p className="text-sm text-muted-foreground">
				{translateTemplate("enterprise.admin.about.background", {
					docs: (
						<a
							className="inline-flex items-center gap-1 text-primary underline"
							href={`https://gram.ax/resources/docs/${docsLanguage}deploy/gramax-enterprise-server/operations/healthchecks`}
							rel="noopener noreferrer"
							target="_blank"
						>
							{t("enterprise.admin.about.diagnostics")}
							<Icon aria-hidden="true" icon="external-link" />
						</a>
					),
				})}
			</p>
		</div>
	);
};

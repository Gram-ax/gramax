import { useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import LicenseComponent from "@ext/enterprise/components/admin/settings/license/LicenseComponent";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@ui-kit/Tabs";
import { useEffect, useState } from "react";
import { ComponentStatusPage } from "./ComponentStatusPage";

const AboutPage = () => {
	const { pageParams } = useAdminNavigation(Page.ABOUT);
	const [tab, setTab] = useState<string>(pageParams?.tab ?? "license");
	useEffect(() => setTab(pageParams?.tab ?? "license"), [pageParams?.tab]);
	useAdminHeader({ title: getAdminPageTitle(Page.ABOUT) });
	return (
		<Tabs onValueChange={setTab} value={tab}>
			<TabsList aria-label={t("enterprise.admin.pages.about")}>
				<TabsTrigger value="license">{t("enterprise.admin.pages.license")}</TabsTrigger>
				<TabsTrigger value="status">{t("enterprise.admin.about.state")}</TabsTrigger>
			</TabsList>
			<TabsContent className="mt-6" value="status">
				<ComponentStatusPage openLicense={() => setTab("license")} />
			</TabsContent>
			<TabsContent className="mt-6 data-[state=inactive]:hidden" forceMount value="license">
				<LicenseComponent />
			</TabsContent>
		</Tabs>
	);
};

export default AboutPage;

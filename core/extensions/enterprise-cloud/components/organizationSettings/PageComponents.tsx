import GesCloudBillingComponent, {
	type GesCloudBillingComponentProps,
} from "@ext/enterprise-cloud/components/organizationSettings/settings/billing/GesCloudBillingComponent";
import GesCloudUsersComponent, {
	type GesCloudUsersComponentProps,
} from "@ext/enterprise-cloud/components/organizationSettings/settings/members/GesCloudMembersComponent";
import GesCloudOrganizationComponent from "@ext/enterprise-cloud/components/organizationSettings/settings/organization/GesCloudOrganizationComponent";
import GesCloudTokensComponent from "@ext/enterprise-cloud/components/organizationSettings/settings/tokens/GesCloudTokensComponent";
import GesCloudOrgSettingsPage from "@ext/enterprise-cloud/types/GesCloudOrgSettingsPage";
import type { ReactNode } from "react";
import { OrganizationSettingsTabWrapper } from "./OrganizationSettingsTabWrapper";
import GesCloudDocumentsComponent from "./settings/documents/GesCloudDocumentsComponent";
import GesCloudReposComponent from "./settings/repos/GesCloudReposComponents";

type PageRenderer = (props: unknown) => ReactNode;

export const PageComponents: Record<GesCloudOrgSettingsPage, PageRenderer> = {
	[GesCloudOrgSettingsPage.ORGANIZATION]: () => (
		<OrganizationSettingsTabWrapper>
			<GesCloudOrganizationComponent />
		</OrganizationSettingsTabWrapper>
	),
	[GesCloudOrgSettingsPage.MEMBERS]: ({ subscription, refreshSubscription }: GesCloudUsersComponentProps) => (
		<OrganizationSettingsTabWrapper className="flex flex-1 flex-col">
			<GesCloudUsersComponent refreshSubscription={refreshSubscription} subscription={subscription} />
		</OrganizationSettingsTabWrapper>
	),
	[GesCloudOrgSettingsPage.BILLING]: ({ subscription, refreshSubscription }: GesCloudBillingComponentProps) => (
		<OrganizationSettingsTabWrapper>
			<GesCloudBillingComponent refreshSubscription={refreshSubscription} subscription={subscription} />
		</OrganizationSettingsTabWrapper>
	),
	[GesCloudOrgSettingsPage.REPOS]: () => (
		<OrganizationSettingsTabWrapper className="flex flex-1 flex-col">
			<GesCloudReposComponent />
		</OrganizationSettingsTabWrapper>
	),
	[GesCloudOrgSettingsPage.TOKENS]: () => (
		<OrganizationSettingsTabWrapper className="flex flex-1 flex-col">
			<GesCloudTokensComponent />
		</OrganizationSettingsTabWrapper>
	),
	[GesCloudOrgSettingsPage.DOCUMENTS]: () => (
		<OrganizationSettingsTabWrapper>
			<GesCloudDocumentsComponent />
		</OrganizationSettingsTabWrapper>
	),
};

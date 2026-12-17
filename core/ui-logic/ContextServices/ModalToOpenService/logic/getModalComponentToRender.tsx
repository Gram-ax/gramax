import ActionConfirm from "@components/Atoms/ActionConfirm";
import MediaPreview from "@components/Atoms/Image/modalImage/MediaPreview";
import ModalLoading from "@components/ModalLoading";
import UnsavedChangesModal from "@components/UnsavedChangesModal";
import { AgentContextUsageModal } from "@ext/agent/components/panel/AgentContextUsageModal";
import EditMarkdown from "@ext/article/actions/EditMarkdown";
import DuplicateArticleDialog from "@ext/article/actions/move/DuplicateArticleDialog";
import BugsnagModal from "@ext/bugsnag/components/BugsnagModal";
import DuplicateCatalogDialog from "@ext/catalog/actions/move/components/DuplicateCatalogDialog";
import ReformatCatalogConfirm from "@ext/catalog/actions/reformat/ReformatCatalogConfirm";
import ReformatCatalogReport from "@ext/catalog/actions/reformat/ReformatCatalogReport";
import NotificationSettingsModal from "@ext/enterprise/components/NotificationSettingsModal";
import { SignInEnterpriseTauriForm } from "@ext/enterprise/components/SingInOut/SignInEnterpriseTauriForm";
import SignOutEnterprise from "@ext/enterprise/components/SingInOut/SignOutEnterprise";
import { CreateOrganizationFormModal } from "@ext/enterprise-cloud/components/CreateOrganizationFormModal";
import GesCloudLinkOrganizationSwitch from "@ext/enterprise-cloud/components/GesCloudLinkOrganizationSwitch";
import { GesCloudSignInFormModal } from "@ext/enterprise-cloud/components/GesCloudSignInFormModal";
import { InviteMismatchModal } from "@ext/enterprise-cloud/components/InviteMismatchModal";
import { OrganizationAccessDeniedModal } from "@ext/enterprise-cloud/components/OrganizationAccessDeniedModal";
import { OrganizationSwitchRefusalModal } from "@ext/enterprise-cloud/components/OrganizationSwitchRefusalModal";
import { GesCloudOrganizationSettingsModal } from "@ext/enterprise-cloud/components/organizationSettings/OrganizationSettings";
import { LegalEntitySwitchModal } from "@ext/enterprise-cloud/components/organizationSettings/settings/billing/LegalEntitySwitchModal";
import { PayerTypeChooseModal } from "@ext/enterprise-cloud/components/organizationSettings/settings/components/PayerTypeChooseModal";
import { TariffChooseModal } from "@ext/enterprise-cloud/components/organizationSettings/settings/components/TariffChooseModal";
import { PurchaseSeatPayModal } from "@ext/enterprise-cloud/components/payModals/PurchaseSeatPayModal";
import { RecoverPayModal } from "@ext/enterprise-cloud/components/payModals/RecoverPayModal";
import GesCloudSignOutModal from "@ext/enterprise-cloud/components/SignInOut/GesCloudSignOutModal";
import { StaticSiteCopyModal } from "@ext/enterprise-cloud/components/StaticSiteCopyModal";
import { CreateAccessTokenModal } from "@ext/enterpriseCommon/components/accessTokens/CreateAccessTokenModal";
import { ShowAccessTokenModal } from "@ext/enterpriseCommon/components/accessTokens/ShowAccessTokenModal";
import { PublishNewCatalogModal } from "@ext/enterpriseCommon/components/PublishNewCatalogModal";
import MergeModal from "@ext/git/actions/Branch/components/MergeModal";
import CreateMergeRequestModal from "@ext/git/actions/Branch/components/MergeRequest/CreateMergeRequest";
import CloneModal from "@ext/git/actions/Clone/components/CloneModal";
import MergeConflictConfirm from "@ext/git/actions/MergeConflictHandler/components/MergeConflictConfirm";
import MergeResolver from "@ext/git/actions/MergeConflictHandler/components/MergeResolver";
import LfsAutoAttachmentsDialog from "@ext/git/actions/Sync/components/LfsAutoAttachmentsDialog";
import LfsMigrationDialog from "@ext/git/actions/Sync/components/LfsMigrationDialog";
import CheckoutHandler from "@ext/git/core/GitPathnameHandler/checkout/components/CheckoutHandler";
import CloneHandler from "@ext/git/core/GitPathnameHandler/clone/components/CloneHandler";
import OtherStorageHandler from "@ext/git/core/GitPathnameHandler/clone/components/OtherStorageHandler";
import PullHandler from "@ext/git/core/GitPathnameHandler/pull/components/PullHandler";
import PublishCatalogSettingsDialog from "@ext/git/core/GitPublish/PublishCatalogSettingsDialog";
import Healthcheck from "@ext/healthcheck/components/Healthcheck";
import CommonUnsupportedElementsModal from "@ext/import/components/CommonUnsupportedElementsModal";
import ImportModal from "@ext/import/components/ImportModal";
import PropsEditor from "@ext/item/actions/propsEditor/components/PropsEditor";
import OtherLanguagesPresentWarning from "@ext/localization/actions/OtherLanguagesPresentWarning";
import BpmnEditor from "@ext/markdown/elements/diagrams/diagrams/bpmn/BpmnEditor";
import DiagramsEditor from "@ext/markdown/elements/diagrams/edit/components/DiagramsEditor";
import FilePreviewModal from "@ext/markdown/elements/file/edit/components/Preview/FilePreviewModal";
import FragmentAlreadyUseWarn from "@ext/markdown/elements/fragment/edit/components/FragmentAlreadyUseWarn";
import HTMLEditor from "@ext/markdown/elements/html/edit/components/HTMLEditButton";
import HTMLPreview from "@ext/markdown/elements/html/render/components/HTMLPreview";
import VideoProblemDialog from "@ext/markdown/elements/video/edit/components/VideoProblemDialog";
import PropertyEditor from "@ext/properties/components/Modals/PropertyEditor";
import AppSettingsEditor from "@ext/settings/components/AppSettingsEditor";
import CloudModal from "@ext/static/components/CloudModal";
import CreateStorageModal from "@ext/storage/components/CreateStorageModal";
import InitStorageModal from "@ext/storage/components/InitStorageModal";
import TemplateContentWarning from "@ext/templates/components/TemplateContentWarning";
import CreateWorkspaceForm from "@ext/workspace/components/CreateWorkspaceForm";
import { AlertConfirm } from "@ui-kit/AlertDialog";
import { lazy, type ReactNode } from "react";
import GesCloudAppSettingsEditor from "../../../../extensions/enterprise-cloud/components/GesCloudAppSettingsEditor";
import { CancelSubscriptionModal } from "../../../../extensions/enterprise-cloud/components/organizationSettings/settings/components/CancelSubscriptionModal";
import DefaultModal from "../components/DefaultModal";
import ModalToOpen from "../model/ModalsToOpen";

const getModalComponentToRender: {
	// biome-ignore lint/suspicious/noExplicitAny: it's ok
	[type in ModalToOpen]: (args: { [name: string]: any }) => ReactNode;
} = {
	[ModalToOpen.DuplicateCatalogDialog]: DuplicateCatalogDialog,
	[ModalToOpen.DuplicateArticleDialog]: DuplicateArticleDialog,
	[ModalToOpen.ReformatCatalogConfirm]: ReformatCatalogConfirm,
	[ModalToOpen.ReformatCatalogReport]: ReformatCatalogReport,
	[ModalToOpen.MergeConfirm]: MergeConflictConfirm,
	[ModalToOpen.MergeResolver]: MergeResolver,

	[ModalToOpen.CheckoutHandler]: CheckoutHandler,
	[ModalToOpen.PullHandler]: PullHandler,
	[ModalToOpen.CloneHandler]: CloneHandler,
	[ModalToOpen.OtherStorageHandler]: OtherStorageHandler,
	[ModalToOpen.Clone]: CloneModal,

	[ModalToOpen.ImportModal]: ImportModal,

	[ModalToOpen.FragmentAlreadyUseWarn]: FragmentAlreadyUseWarn,

	[ModalToOpen.Loading]: ModalLoading,

	[ModalToOpen.MultilangActionConfirm]: OtherLanguagesPresentWarning,

	[ModalToOpen.DiagramEditor]: DiagramsEditor,
	[ModalToOpen.BpmnEditor]: BpmnEditor,
	[ModalToOpen.HTMLEditor]: HTMLEditor,
	[ModalToOpen.HTMLPreview]: HTMLPreview,

	[ModalToOpen.Merge]: MergeModal,
	[ModalToOpen.CreateMergeRequest]: CreateMergeRequestModal,

	[ModalToOpen.CreateStorage]: CreateStorageModal,
	[ModalToOpen.InitStorage]: InitStorageModal,

	[ModalToOpen.TemplateContentWarning]: TemplateContentWarning,
	[ModalToOpen.PropertySettings]: PropertyEditor,

	[ModalToOpen.CloudModal]: CloudModal,

	[ModalToOpen.ItemPropsEditor]: PropsEditor,

	[ModalToOpen.CreateWorkspaceForm]: CreateWorkspaceForm,

	[ModalToOpen.MediaPreview]: MediaPreview,
	[ModalToOpen.FilePreview]: FilePreviewModal,

	[ModalToOpen.EnterpriseLogout]: SignOutEnterprise,
	[ModalToOpen.MarkdownEditor]: EditMarkdown,
	[ModalToOpen.BugsnagModal]: BugsnagModal,
	[ModalToOpen.UnsupportedElements]: CommonUnsupportedElementsModal,
	[ModalToOpen.NotificationSettings]: NotificationSettingsModal,

	[ModalToOpen.Healthcheck]: Healthcheck,

	[ModalToOpen.ActionConfirm]: ActionConfirm,

	[ModalToOpen.GesAdmin]: lazy(() =>
		import("@ext/enterprise/components/admin/Admin").then((module) => ({ default: module.Admin })),
	),

	[ModalToOpen.DefaultModal]: DefaultModal,
	[ModalToOpen.UnsavedChangesModal]: UnsavedChangesModal,

	[ModalToOpen.TauriGesSignIn]: SignInEnterpriseTauriForm,

	[ModalToOpen.CreateAccessToken]: CreateAccessTokenModal,
	[ModalToOpen.ShowAccessToken]: ShowAccessTokenModal,

	[ModalToOpen.PublishNewCatalogModal]: PublishNewCatalogModal,
	[ModalToOpen.GesCloudSignIn]: GesCloudSignInFormModal,
	[ModalToOpen.TariffChoose]: TariffChooseModal,
	[ModalToOpen.GesCloudPurchaseSeatPayModal]: PurchaseSeatPayModal,
	[ModalToOpen.GesCloudPayerTypeChoose]: PayerTypeChooseModal,
	[ModalToOpen.GesCloudLegalEntitySwitch]: LegalEntitySwitchModal,
	[ModalToOpen.GesCloudInviteMismatch]: InviteMismatchModal,
	[ModalToOpen.GesCloudOrganizationAccessDenied]: OrganizationAccessDeniedModal,
	[ModalToOpen.GesCloudStaticSiteCopy]: StaticSiteCopyModal,
	[ModalToOpen.GesCloudLinkOrganizationSwitch]: GesCloudLinkOrganizationSwitch,
	[ModalToOpen.GesCloudOrganizationSwitchRefusal]: OrganizationSwitchRefusalModal,
	[ModalToOpen.CreateOrganizationFormModal]: CreateOrganizationFormModal,
	[ModalToOpen.GesCloudOrganizationSettings]: GesCloudOrganizationSettingsModal,
	[ModalToOpen.GesCloudSignOut]: GesCloudSignOutModal,
	[ModalToOpen.GesAppSettings]: GesCloudAppSettingsEditor,
	[ModalToOpen.GesCloudRecoverPaymentInfo]: RecoverPayModal,
	[ModalToOpen.CancelSubscription]: CancelSubscriptionModal,

	[ModalToOpen.AlertConfirm]: AlertConfirm,
	[ModalToOpen.LfsMigration]: LfsMigrationDialog,
	[ModalToOpen.LfsAutoAttachments]: LfsAutoAttachmentsDialog,
	[ModalToOpen.PublishCatalogSettings]: PublishCatalogSettingsDialog,
	[ModalToOpen.VideoProblem]: VideoProblemDialog,

	[ModalToOpen.AppSettings]: AppSettingsEditor,
	[ModalToOpen.AgentContextUsageModal]: AgentContextUsageModal,
};

export default getModalComponentToRender;

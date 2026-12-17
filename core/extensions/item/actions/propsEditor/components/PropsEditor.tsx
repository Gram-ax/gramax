import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { ObjectNotificationSettings } from "@ext/enterprise/notifications/subscriptions/ObjectNotificationSettings";
import {
	isObjectNotificationTab,
	type ObjectNotificationTab,
	useObjectNotificationAccess,
} from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import { useObjectSubscriptionDraft } from "@ext/enterprise/notifications/subscriptions/useObjectSubscriptionDraft";
import { AliasesPropsSection } from "@ext/item/actions/propsEditor/components/sections/AliasesPropsSection";
import { GeneralPropsSection } from "@ext/item/actions/propsEditor/components/sections/GeneralPropsSection";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import { usePropsEditorForm } from "@ext/item/actions/propsEditor/logic/usePropsEditorForm";
import { type PropsEditorTarget, usePropsEditorSubmit } from "@ext/item/actions/propsEditor/logic/usePropsEditorSubmit";
import { type PropsEditorTab, usePropsEditorTabs } from "@ext/item/actions/propsEditor/logic/usePropsEditorTabs";
import OtherLanguagesPresentWarning from "@ext/localization/actions/OtherLanguagesPresentWarning";
import t from "@ext/localization/locale/translate";
import {
	isReadOnlyGroup,
	useNavigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { QuizPassingSection } from "@ext/quiz/components/QuizPassingSection";
import { useShowQuizSettings } from "@ext/quiz/hooks/useShowQuizSettings";
import { AppSettingsSidebarTabsRenderer } from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import { useSettingsCloseGuard } from "@ext/settings/components/useSettingsCloseGuard";
import { Button } from "@ui-kit/Button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@ui-kit/Dialog";
import { Loader } from "@ui-kit/Loader";
import { SettingsForm, SettingsWindow } from "@ui-kit/SettingsWindow";
import { type FC, useEffect, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import PropsEditorSkeleton from "./PropsEditorSkeleton";

interface PropsEditorProps extends PropsEditorTarget {
	onClose: () => void;
	initialTab?: PropsEditorTab;
}

interface PropsEditorViewProps extends PropsEditorProps {
	item: ClientArticleProps;
	submit: (data: PropsEditorFormValues) => Promise<void>;
	isCurrentItem: boolean;
	initialTab?: PropsEditorTab;
}

interface SaveButtonProps {
	form: UseFormReturn<PropsEditorFormValues>;
	item: ClientArticleProps;
	isSaving: boolean;
	onSubmit: () => void;
	outsideForm?: boolean;
}

const SaveButton = ({ form, item, isSaving, onSubmit, outsideForm }: SaveButtonProps) => {
	const isOnlyTitleChanged = form.watch("title") !== item.title && form.watch("fileName") === item.fileName;
	const content = (
		<>
			{isSaving && <Loader size="sm" />}
			{t("save")}
		</>
	);

	if (isOnlyTitleChanged)
		return (
			<Button
				disabled={isSaving}
				onClick={outsideForm ? onSubmit : undefined}
				type={outsideForm ? "button" : "submit"}
				variant="primary"
			>
				{content}
			</Button>
		);

	return (
		<OtherLanguagesPresentWarning action={onSubmit}>
			<Button disabled={isSaving} type="button" variant="primary">
				{content}
			</Button>
		</OtherLanguagesPresentWarning>
	);
};

export const PropsEditorView: FC<PropsEditorViewProps> = ({
	onClose,
	submit,
	item,
	itemLink,
	isCategory,
	isCurrentItem,
	initialTab,
}) => {
	const showQuiz = useShowQuizSettings(isCurrentItem);
	const { showNotifications, showSubscribers } = useObjectNotificationAccess();
	const isReadOnlyItem = useNavigationTreeStore((s) => isReadOnlyGroup(s, itemLink.ref.path));
	const canEdit = !PageDataContextService.value?.conf?.isReadOnly && !isReadOnlyItem;
	const { items, activeTab, setActiveTab, revealError } = usePropsEditorTabs(
		showQuiz,
		initialTab,
		showNotifications,
		showSubscribers,
		canEdit,
	);
	const notificationsActive = isObjectNotificationTab(activeTab);
	const draft = useObjectSubscriptionDraft(itemLink.ref.path, notificationsActive);
	const { form, onSubmit, isSaving } = usePropsEditorForm({
		item,
		itemLink,
		submit: async (data) => {
			const onlySubscriptions = draft.dirty && !form.formState.isDirty;
			if (!(await draft.saveChanges())) {
				if (!notificationsActive) setActiveTab("notifications");
				return;
			}
			if (onlySubscriptions) return onClose();
			await submit(data);
		},
		onInvalid: revealError,
	});
	const guard = useSettingsCloseGuard({
		isDirty: form.formState.isDirty || draft.dirty,
		onClose,
		onDiscard: () => form.reset(),
	});

	const saving = isSaving || draft.state.saving;
	const saveButton =
		!form.formState.isDirty && (notificationsActive || draft.dirty) ? (
			<Button
				disabled={draft.unavailable || !draft.dirty}
				onClick={async () => {
					if (await draft.saveChanges()) onClose();
				}}
				type="button"
			>
				{t("save")}
			</Button>
		) : (
			<SaveButton
				form={form}
				isSaving={saving || (notificationsActive && draft.dirty && draft.unavailable)}
				item={item}
				onSubmit={onSubmit}
				outsideForm={notificationsActive}
			/>
		);

	const sections: Record<Exclude<PropsEditorTab, ObjectNotificationTab>, JSX.Element> = {
		general: <GeneralPropsSection form={form} isCategory={isCategory} item={item} itemLink={itemLink} />,
		quiz: <QuizPassingSection form={form} />,
		aliases: <AliasesPropsSection form={form} item={item} />,
	};

	return (
		<SettingsWindow
			confirmationDialog={guard.confirmationDialog}
			mainContent={
				notificationsActive ? (
					<ObjectNotificationSettings
						embeddedSaveButton={saveButton}
						itemRefPath={itemLink.ref.path}
						section={activeTab}
						state={draft.state}
					/>
				) : (
					<SettingsForm form={form} onSubmit={onSubmit} primaryButton={saveButton}>
						{sections[activeTab]}
					</SettingsForm>
				)
			}
			onClose={guard.close}
			onDialogOpenChange={(open) => {
				if (!saving) guard.onDialogOpenChange(open);
			}}
			open={guard.open}
			sidebarTabs={
				<AppSettingsSidebarTabsRenderer
					active={activeTab}
					items={items}
					onChange={(key) => setActiveTab(key as PropsEditorTab)}
				/>
			}
			startOnPage={!!initialTab}
			title={t(`${isCategory ? "section" : "article"}.configure.title`)}
		/>
	);
};

const useItemProps = (path: string, onFail: () => void) => {
	const apiUrlCreator = useApiUrlCreator();
	const [item, setItem] = useState<ClientArticleProps>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refetch only for another item
	useEffect(() => {
		let isActual = true;
		void (async () => {
			const response = await FetchService.fetch(apiUrlCreator.getItemProps(path));
			if (!isActual) return;
			if (!response.ok) return onFail();
			setItem((await response.json()) as ClientArticleProps);
		})();
		return () => {
			isActual = false;
		};
	}, [path]);

	return item;
};

const LoadedPropsEditor: FC<PropsEditorProps & { item: ClientArticleProps }> = (props) => {
	const { item, onClose } = props;
	const isCurrentItem = useArticlePropsStore((state) => state.data.ref.path === item.ref.path);
	const submit = usePropsEditorSubmit({ ...props, isCurrentItem, onSaved: onClose });

	return <PropsEditorView {...props} isCurrentItem={isCurrentItem} submit={submit} />;
};

const PropsEditor: FC<PropsEditorProps> = (props) => {
	const { onClose, itemLink, isCategory } = props;
	const item = useItemProps(itemLink.ref.path, onClose);

	if (item) return <LoadedPropsEditor {...props} item={item} />;

	return (
		<Dialog onOpenChange={(open) => !open && onClose()} open>
			<DialogContent data-modal-root>
				<DialogHeader>
					<DialogTitle>{t(`${isCategory ? "section" : "article"}.configure.title`)}</DialogTitle>
				</DialogHeader>
				<PropsEditorSkeleton />
			</DialogContent>
		</Dialog>
	);
};

export default PropsEditor;

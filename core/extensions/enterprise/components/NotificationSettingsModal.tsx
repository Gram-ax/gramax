import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { CancelButton } from "@ext/enterprise/components/admin/ui-kit/CancelButton";
import NotificationUsersField from "@ext/enterprise/components/NotificationUsersField";
import type { ArticleNotificationSettings } from "@ext/enterprise/notifications/types";
import { NotificationState } from "@ext/enterprise/notifications/types";
import { useRecipientOptions } from "@ext/enterprise/notifications/useRecipientOptions";
import t from "@ext/localization/locale/translate";
import { zodResolver } from "@hookform/resolvers/zod";
import {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@ui-kit/Dialog";
import { Field } from "@ui-kit/Field";
import { Form, FormSectionTitle, FormStack } from "@ui-kit/Form";
import { Label } from "@ui-kit/Label";
import { MultiSelect } from "@ui-kit/MultiSelect";
import { RadioGroup, RadioGroupItem } from "@ui-kit/RadioGroup";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

export interface NotificationSettingsModalProps {
	initialIsOpen?: boolean;
	onClose?: () => void;
	itemRefPath: string;
}

const formSchema = z.object({
	state: z.string(),
	groups: z.array(
		z.object({
			value: z.union([z.string(), z.number()]),
			label: z.string(),
		}),
	),
	users: z.array(
		z.object({
			value: z.union([z.string(), z.number()]),
			label: z.string(),
		}),
	),
});

const NotificationSettingsModal = ({ initialIsOpen = true, onClose, itemRefPath }: NotificationSettingsModalProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const { groups, loadGroupOptions, toGroupOptions } = useRecipientOptions();
	const [notifications, setNotifications] = useState<ArticleNotificationSettings | null>(null);

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		defaultValues: {
			state: NotificationState.OnCreate,
			groups: [],
			users: [],
		},
	});

	useEffect(() => {
		const fetchNotifications = async () => {
			const response = await FetchService.fetch(apiUrlCreator.getNotifications(itemRefPath));
			if (!response.ok) return;
			const data = (await response.json()) as ArticleNotificationSettings | null;
			setNotifications(data);
			if (data) {
				form.reset({
					state: data.state || NotificationState.OnCreate,
					groups: form.getValues("groups"),
					users: data.users?.map((email) => ({ value: email, label: email })) || [],
				});
			}
		};
		void fetchNotifications();
	}, [apiUrlCreator, itemRefPath, form]);

	useEffect(() => {
		if (!groups || !Array.isArray(notifications?.groups)) return;
		form.setValue("groups", toGroupOptions(notifications.groups));
	}, [groups, notifications, form, toGroupOptions]);

	const handleOpenChange = (open: boolean) => {
		if (!open) {
			onClose?.();
		}
	};

	const onSubmit = async (values: z.infer<typeof formSchema>) => {
		const groupIds = values.groups.map((g) => g.value);
		const userEmails = values.users.map((u) => u.value);

		await FetchService.fetch(
			apiUrlCreator.updateNotifications(itemRefPath),
			JSON.stringify({
				state: values.state,
				groups: groupIds,
				users: userEmails,
			}),
			MimeTypes.json,
		);

		onClose?.();
	};

	return (
		<Dialog onOpenChange={handleOpenChange} open={initialIsOpen}>
			<DialogContent overlayBlur={false} overlayType="default" style={{ maxWidth: "600px" }}>
				<Form {...form}>
					<form onSubmit={form.handleSubmit(onSubmit)}>
						<DialogHeader className="flex flex-col gap-1.5 border-b-0 pb-0 lg:pb-0">
							<DialogTitle>{t("notifications.settings")}</DialogTitle>
						</DialogHeader>
						<DialogBody>
							<FormStack className="gap-2">
								<FormSectionTitle>{t("notifications.title")}</FormSectionTitle>
								<RadioGroup
									className="mt-0"
									onValueChange={(value) => form.setValue("state", value)}
									value={form.watch("state")}
								>
									<div className="flex items-center space-x-2">
										<RadioGroupItem id="on-create" value={NotificationState.OnCreate} />
										<Label htmlFor="on-create">{t("notifications.on-create")}</Label>
									</div>
									<div className="flex items-center space-x-2">
										<RadioGroupItem id="on-change" value={NotificationState.OnChange} />
										<Label htmlFor="on-change">{t("notifications.on-change")}</Label>
									</div>
									<div className="flex items-center space-x-2">
										<RadioGroupItem id="on-both" value={NotificationState.OnBoth} />
										<Label htmlFor="on-both">{t("notifications.on-both")}</Label>
									</div>
									<div className="flex items-center space-x-2">
										<RadioGroupItem id="disabled" value={NotificationState.Disabled} />
										<Label htmlFor="disabled">{t("notifications.disabled")}</Label>
									</div>
								</RadioGroup>

								<FormSectionTitle className="mt-2">{t("notifications.mailing-list")}</FormSectionTitle>
								<Field
									control={() => (
										<MultiSelect
											emptyText={t("enterprise.admin.resources.groups.not-found")}
											errorText={t("enterprise.admin.search-error")}
											loadOptions={loadGroupOptions}
											onChange={(value) =>
												form.setValue("groups", value as z.infer<typeof formSchema>["groups"])
											}
											placeholder={t("notifications.mailing-list-select-groups")}
											value={form.watch("groups") as SearchSelectOption[]}
										/>
									)}
									layout="vertical"
									title={t("notifications.mailing-list-groups")}
								/>
								<Field
									control={() => (
										<NotificationUsersField
											onChange={(value) =>
												form.setValue("users", value as z.infer<typeof formSchema>["users"])
											}
											value={form.watch("users") as SearchSelectOption[]}
										/>
									)}
									layout="vertical"
									title={t("notifications.mailing-list-users")}
								/>
							</FormStack>
						</DialogBody>
						<DialogFooter className="border-t-0 pt-0 lg:pt-0 flex justify-end gap-2">
							<DialogClose asChild>
								<CancelButton />
							</DialogClose>
							<Button type="submit">{t("save")}</Button>
						</DialogFooter>
					</form>
				</Form>
			</DialogContent>
		</Dialog>
	);
};

export default NotificationSettingsModal;

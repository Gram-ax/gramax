import { loadResourceAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessLoader";
import {
	type CloudInvitation,
	saveResourceAccess,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import { addEditorSeats } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import type { GroupsSettings } from "@ext/enterprise/components/admin/settings/groups/types/GroupsComponentTypes";
import type { GuestsSettings } from "@ext/enterprise/components/admin/settings/guests/types/GuestsComponent";
import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { ShareNotification } from "@ext/enterprise/EnterpriseService";
import type { ResourceAccessConfig } from "@ext/enterprise/notifications/getResourceConfig";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCatalogResource } from "./useCatalogResource";

export const useResourceAccess = ({
	canManageEnterpriseEditors,
	canLoadEnterpriseAccessSettings,
	enabled,
	isOpen,
}: {
	canManageEnterpriseEditors: boolean;
	canLoadEnterpriseAccessSettings: boolean;
	enabled: boolean;
	isOpen: boolean;
}) => {
	const { gesUrl, isCloud, page, resourceId, token } = useCatalogResource();
	const [state, setState] = useState<{
		editorSeats: { count: number; editors: string[] } | null;
		error: boolean;
		membersError: boolean;
		members: GesCloudMember[];
		groups: GroupsSettings;
		guestsSettings: GuestsSettings | null;
		popoverDataResourceId: string | null;
		resource: ResourceAccessConfig | null;
	}>({
		editorSeats: null,
		error: false,
		membersError: false,
		members: [],
		groups: {},
		guestsSettings: null,
		popoverDataResourceId: null,
		resource: null,
	});
	const generation = useRef(0);
	const saving = useRef(false);
	const [isSaving, setIsSaving] = useState(false);

	const load = useCallback(
		async (withPopoverData: boolean) => {
			if (!enabled || !resourceId) return;
			if (saving.current) return;
			const request = ++generation.current;
			try {
				const result = await loadResourceAccess({
					isCloud,
					cloudUrl: page.conf.enterpriseCloud.url,
					gesUrl,
					token,
					resourceId,
					canLoadEnterpriseAccessSettings,
					withPopoverData,
				});
				if (request !== generation.current) return;
				setState((current) => ({
					...result,
					guestsSettings: result.guestsSettings ?? null,
					popoverDataResourceId: withPopoverData ? resourceId : current.popoverDataResourceId,
				}));
			} catch {
				if (request !== generation.current) return;
				setState((current) => ({
					editorSeats: null,
					error: true,
					membersError: false,
					members: [],
					groups: {},
					guestsSettings: null,
					popoverDataResourceId: withPopoverData ? resourceId : current.popoverDataResourceId,
					resource: null,
				}));
			}
		},
		[enabled, gesUrl, isCloud, page.conf.enterpriseCloud.url, resourceId, token, canLoadEnterpriseAccessSettings],
	);
	const reload = useCallback(() => load(isOpen), [load, isOpen]);

	// The share button's status needs the access alone; members, groups and editor seats only serve the open popover.
	useEffect(() => {
		if (!enabled || !resourceId) return;
		void load(false);
		return () => {
			generation.current++;
		};
	}, [enabled, load, resourceId]);

	useEffect(() => {
		if (!isOpen || !enabled || !resourceId) return;
		const refresh = () => void load(true);
		refresh();
		window.addEventListener("focus", refresh);
		return () => window.removeEventListener("focus", refresh);
	}, [isOpen, enabled, load, resourceId]);

	const saveAccess = async (
		access: ResourcesSettings["access"],
		promoteToEditors: string[] = [],
		draftInvitations?: CloudInvitation[],
		shareNotification?: ShareNotification,
		isInvitation = false,
	) => {
		if (!state.resource || state.membersError || saving.current)
			throw new Error("Resource access is unavailable or saving");
		const invitations = draftInvitations ?? [];
		const newEditors = [
			...promoteToEditors,
			...invitations.filter(({ workspaceRole }) => workspaceRole === "editor").map(({ email }) => email),
		];
		if (newEditors.length) {
			if (!state.editorSeats) throw new Error("Editor licenses are unavailable");
			const editors = addEditorSeats(state.editorSeats, newEditors);
			if (editors.editors.length > editors.count) throw new Error("Not enough editor licenses");
		}
		saving.current = true;
		setIsSaving(true);
		generation.current++;
		const previous = state.resource;
		const next = { ...previous, access };
		try {
			const result = await saveResourceAccess({
				resource: next,
				promotions: promoteToEditors,
				invitations,
				shareNotification,
				editorSeats: state.editorSeats,
				isCloud,
				cloudUrl: page.conf.enterpriseCloud.url,
				gesUrl,
				token,
			});
			if (result && result.shareNotification === "partial") {
				toast(t("catalog.share.share-toggle.access.notification-send-partial"), { status: "warning" });
			} else if (result && result.shareNotification === "empty" && isInvitation) {
				toast(t("catalog.share.share-toggle.access.notification-empty-group"), { status: "info" });
			} else if (result && result.shareNotification === "failed") {
				toast(t("catalog.share.share-toggle.access.notification-send-failed"), { status: "warning" });
			} else if (shareNotification && isInvitation && !isCloud) {
				toast(t("catalog.share.share-toggle.access.notification-invitation-sent"), { status: "success" });
			}
		} catch (error) {
			setState((current) => ({ ...current, resource: previous }));
			saving.current = false;
			setIsSaving(false);
			// A refused save may mean lost rights or changed members, and invitations may have partly gone through.
			await reload();
			throw error;
		}
		setState((current) => ({ ...current, resource: next }));
		if (promoteToEditors.length) {
			setState((current) => ({
				...current,
				editorSeats: current.editorSeats
					? addEditorSeats(current.editorSeats, promoteToEditors)
					: current.editorSeats,
			}));
		}
		saving.current = false;
		setIsSaving(false);
		// A GES invitation may have replayed an earlier save after a lost response.
		if (invitations.length || (!isCloud && (shareNotification || previous.accessRevision))) await reload();
	};
	return {
		...state,
		// Cloud answers the repository endpoints to organization owners and admins alone.
		canManageCloudEditors: isCloud ? state.resource !== null : canManageEnterpriseEditors,
		isMembersPending:
			isCloud &&
			enabled &&
			isOpen &&
			Boolean(resourceId) &&
			!state.error &&
			!state.membersError &&
			state.popoverDataResourceId !== resourceId,
		reload,
		saveAccess,
		isSaving,
	};
};

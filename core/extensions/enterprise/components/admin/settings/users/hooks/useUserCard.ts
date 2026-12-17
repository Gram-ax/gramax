import validateEmail from "@core/utils/validateEmail";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useOpenState } from "@ext/enterprise/components/admin/hooks/useOpenState";
import { groupBadgesColumn } from "@ext/enterprise/components/admin/settings/members/config/groupBadgesColumn";
import { groupColumn, groupColumnId } from "@ext/enterprise/components/admin/settings/members/config/groupColumn";
import { useEditorRevoke } from "@ext/enterprise/components/admin/settings/members/hooks/useEditorRevoke";
import { useEditorSlotStatus } from "@ext/enterprise/components/admin/settings/members/hooks/useEditorSlotStatus";
import { useLinkedItems } from "@ext/enterprise/components/admin/settings/members/hooks/useLinkedItems";
import { useMemberAccessTable } from "@ext/enterprise/components/admin/settings/members/hooks/useMemberAccessTable";
import type { AccessChange } from "@ext/enterprise/components/admin/settings/members/model/AccessChange";
import {
	emailKey,
	type GroupMember,
	getAccessRowId,
	getGroupRowId,
	type MemberAggregate,
	type UserMember,
} from "@ext/enterprise/components/admin/settings/members/model/Member";
import { limitRepositoryEditorRoles } from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import { repoColumnId } from "@ext/enterprise/components/admin/settings/resources/model/repoColumn";
import { buildUserChanges } from "@ext/enterprise/components/admin/settings/users/model/buildUserChanges";
import { useRowSelectionWithData } from "@ext/enterprise/components/admin/ui-kit/table/useRowSelection";
import { useEditorSheet } from "@ext/enterpriseCommon/hooks/useEditorSheet";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { useCallback, useEffect, useMemo, useState } from "react";

interface UseUserCardArgs {
	user?: UserMember | null;
	aggregate: MemberAggregate;
	onApply: (changes: AccessChange[]) => Promise<void>;
	onClose: () => void;
}

export const useUserCard = ({ user, aggregate, onApply, onClose }: UseUserCardArgs) => {
	const isAdd = !user;
	const { getUserRules, ssoUsersEnabled, ssoUsersRegistry } = useSettings();
	const [email, setEmail] = useState(user?.value ?? "");
	const [emailError, setEmailError] = useState<string | null>(null);
	const [isEditor, setIsEditor] = useState(Boolean(user?.isEditor));
	const wasWorkspaceOwner = user?.isWorkspaceOwner ?? false;
	const [isOwner, setIsOwner] = useState(wasWorkspaceOwner);
	const sheetError = useAlertMessage();
	const [submitAttempted, setSubmitAttempted] = useState(false);

	const groupPickerState = useOpenState({ keyBase: "group" });

	const handleSetIsEditor = useCallback((val: boolean) => {
		setIsEditor(val);
		if (!val) setIsOwner(false);
	}, []);

	const roleRules = useMemo(() => limitRepositoryEditorRoles(getUserRules(), isEditor), [getUserRules, isEditor]);

	const { wasEditor, editorSlotsFull, effectiveEditorsUsed } = useEditorSlotStatus({
		email: user?.value ?? "",
		isEditor,
		aggregate,
	});

	const {
		originalAccesses,
		accessRows,
		accessColumns,
		accessRowVersions,
		validateAccesses,
		accessPreselected,
		accessSelection,
		setAccessSelection,
		selectedAccesses,
		removeSelectedAccesses,
		accessPickerState,
		addAccesses,
		demoteAccessesToReader,
	} = useMemberAccessTable({ email: user?.value ?? "", aggregate, roleRules });

	const editorRevoke = useEditorRevoke({
		accesses: accessRows,
		setIsEditor: handleSetIsEditor,
		demoteAccessesToReader,
	});

	const originalGroups = useMemo(
		() => (user ? (aggregate.userToGroups.get(emailKey(user.value)) ?? []) : []),
		[user, aggregate],
	);

	const [groupRowsMap, setGroupRowsMap] = useState(() => {
		const res = new Map<string, GroupMember>();
		originalGroups.forEach((x) => {
			const group = aggregate.groupsById.get(x);
			if (!group) return;
			res.set(group.id, group);
		});
		return res;
	});

	const {
		rows: groupRows,
		add: addGroups,
		remove: removeGroups,
	} = useLinkedItems({
		rowsMap: groupRowsMap,
		setRowsMap: setGroupRowsMap,
		getId: getGroupRowId,
	});

	const groupsColumns = useMemo<ColumnDef<GroupMember>[]>(
		() => [
			groupColumn({
				getId: (row) => row.id,
				getLabel: (row) => row.name,
			}),
			groupBadgesColumn({
				getId: (row) => row.id,
				getSource: (row) => row.source,
				isWorkspaceOwner: (row) => row.isWorkspaceOwner,
				isArchived: (row) => !!row.isArchived,
			}),
		],
		[],
	);

	const groupPreselected = useMemo(() => new Set(groupRows.map((x) => x.id)), [groupRows]);

	const {
		rowSelection: groupSelection,
		setRowSelection: setGroupSelection,
		selectedRows: selectedGroups,
	} = useRowSelectionWithData(groupRows, getGroupRowId);

	const removeSelectedGroups = useCallback(() => {
		// Membership of an archived group is read-only: it comes back as it was when the group is restored.
		removeGroups(selectedGroups.filter((x) => !x.isArchived).map((x) => x.id));
	}, [selectedGroups, removeGroups]);

	const buildChanges = useCallback(() => {
		return buildUserChanges({
			isAdd,
			email: isAdd ? email.trim() : email,
			isEditor,
			wasEditor,
			editorsList: aggregate.editors.map((x) => x.value),
			accesses: accessRows,
			originalAccesses,
			groups: groupRows.map((x) => x.id),
			originalGroups: originalGroups,
			isWorkspaceOwner: isOwner,
			wasWorkspaceOwner,
		});
	}, [
		accessRows,
		aggregate.editors,
		isAdd,
		isEditor,
		isOwner,
		wasWorkspaceOwner,
		groupRows,
		originalAccesses,
		originalGroups,
		wasEditor,
		email,
	]);

	const isDuplicate = useCallback(
		(id: string) => {
			const key = emailKey(id.trim());
			if (!key || key === emailKey(user?.value ?? "")) return false;
			return aggregate.usersByValue.has(key);
		},
		[aggregate.usersByValue, user],
	);

	const validateEmailField = useCallback(
		(id: string) => {
			const trimmed = id.trim();
			if (!trimmed) return t("enterprise.admin.errors.email-required");
			if (!validateEmail(trimmed)) return t("enterprise.admin.errors.email-invalid");
			if (isDuplicate(trimmed)) return t("enterprise.admin.users.errors.exists");
			return null;
		},
		[isDuplicate],
	);

	const handleEmailBlur = useCallback(() => {
		const err = validateEmailField(email);
		setEmailError(err);
	}, [email, validateEmailField]);

	const handleEmailChange = useCallback(
		(val: string) => {
			setEmail(val);
			if (submitAttempted) {
				const err = validateEmailField(val);
				setEmailError(err);
			}
		},
		[submitAttempted, validateEmailField],
	);

	const needsAccess = !user?.isSso && !isEditor && accessRows.length === 0 && groupRows.length === 0;

	useEffect(() => {
		if (sheetError.isShown && !needsAccess) {
			sheetError.hide();
		}
	}, [sheetError.hide, sheetError.isShown, needsAccess]);

	const validate = useCallback(async () => {
		const emailErr = validateEmailField(email);
		setEmailError(emailErr);
		const accessesValid = validateAccesses();
		let sheetErrored = false;
		if (needsAccess && (!ssoUsersEnabled || ssoUsersRegistry)) {
			sheetError.alert(t("enterprise.admin.users.errors.needs-access"));
			sheetErrored = true;
		}
		const valid = !emailErr && !sheetErrored && accessesValid;
		if (!valid) setSubmitAttempted(true);
		return valid;
	}, [email, needsAccess, validateEmailField, validateAccesses, ssoUsersEnabled, ssoUsersRegistry, sheetError.alert]);

	const { saving, saveError, showUnsaved, setShowUnsaved, requestClose, persist, submit, close } = useEditorSheet({
		buildChanges,
		apply: onApply,
		onClose,
		validate,
	});

	return {
		data: {
			name: user?.name ?? "",
			email,
			setEmail: handleEmailChange,
			emailError,
			onEmailBlur: handleEmailBlur,
			isEditor,
			setIsEditor: editorRevoke.setIsEditor,
			isWorkspaceOwner: isOwner,
			setWorkspaceOwner: setIsOwner,
		},
		access: {
			rows: accessRows,
			rowVersions: accessRowVersions,
			getId: getAccessRowId,
			columns: accessColumns,
			preselected: accessPreselected,
			selection: accessSelection,
			setSelection: setAccessSelection,
			selected: selectedAccesses,
			removeSelected: removeSelectedAccesses,
			searchColumnId: repoColumnId,
			picker: {
				...accessPickerState,
				picked: addAccesses,
			},
		},
		group: {
			rows: groupRows,
			getId: getGroupRowId,
			columns: groupsColumns,
			preselected: groupPreselected,
			selection: groupSelection,
			setSelection: setGroupSelection,
			selected: selectedGroups,
			removeSelected: removeSelectedGroups,
			searchColumnId: groupColumnId,
			picker: {
				...groupPickerState,
				picked: addGroups,
			},
		},
		form: {
			submit,
			persist,
			close,
			sheetError,
			saveError,
			saving,
			showUnsaved,
			setShowUnsaved,
			requestClose,
		},
		aggregate,
		isAdd,
		roleRules,
		editorRevokeDialog: editorRevoke.dialog,
		editorSlotsFull,
		editorLimit: aggregate.editorLimit,
		effectiveEditorsUsed,
	};
};

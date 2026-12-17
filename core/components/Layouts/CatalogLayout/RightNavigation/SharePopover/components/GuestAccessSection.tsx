import type {
	AccessRowEditing,
	SaveRow,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useAccessRowSave";
import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import { roleStateOf } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/roleStateOf";
import { memberRoleChange } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessChanges";
import { changeDraftRole } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import { useGuestRoleRules } from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import type {
	ClientAccess,
	ClientAccessUser,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import t from "@ext/localization/locale/translate";
import type { Dispatch, SetStateAction } from "react";
import { AccessRoleControl } from "./AccessRoleControl";
import { AccessUserRow } from "./AccessRow";
import { AccessSection } from "./AccessSection";
import { DraftBadge } from "./DraftBadge";

export type GuestRowEditing = {
	access: ClientAccess | null;
	drafts: ClientAccessUser[];
	editing: AccessRowEditing;
	onDraftsChange: Dispatch<SetStateAction<ClientAccessUser[]>>;
	saveRow: SaveRow;
};

/** A guest is always a reader: the only change is removal, of a draft in place or of a saved guest at once. */
const GuestRoleControl = ({ guest, rowEditing }: { guest: ClientAccessUser; rowEditing: GuestRowEditing }) => {
	const { roleRules } = useGuestRoleRules();
	const { access, drafts, editing, onDraftsChange, saveRow } = rowEditing;

	const removeGuest = () => {
		if (!access) return;
		const isGuest = (draft: ClientAccessUser) => normalizeEmail(draft.value) === normalizeEmail(guest.value);
		if (drafts.some(isGuest)) {
			onDraftsChange((current) => changeDraftRole(current, isGuest, "remove"));
			return;
		}
		void saveRow({ value: guest.value, role: "remove" }, [memberRoleChange(access, guest.value, "remove")]);
	};

	return (
		<AccessRoleControl
			editing={editing}
			getRoleState={roleStateOf(roleRules)}
			onChange={(role) => role === "remove" && removeGuest()}
			role={guest.role}
			showManagedHint={false}
			value={guest.value}
		/>
	);
};

const guestKey = (guest: ClientAccessUser) => normalizeEmail(guest.value);

export const GuestAccessSection = ({ rows, rowEditing }: { rows: ClientAccessUser[]; rowEditing: GuestRowEditing }) => {
	const draftEmails = new Set(rowEditing.drafts.map((draft) => normalizeEmail(draft.value)));

	return (
		<AccessSection
			getKey={guestKey}
			renderRow={(guest) => (
				<AccessUserRow
					badges={draftEmails.has(normalizeEmail(guest.value)) && <DraftBadge />}
					roleControl={<GuestRoleControl guest={guest} rowEditing={rowEditing} />}
					scrollKey={`guest:${guestKey(guest)}`}
					user={guest}
				/>
			)}
			rows={rows}
			title={t("catalog.share.share-toggle.access.guests")}
		/>
	);
};

type GuestCandidate = { email: string; isNew: boolean };

export const GuestSearchResults = ({
	accessGuests,
	newGuest,
	onAdd,
	results,
	rowEditing,
}: {
	/** External readers who already have access and match the query. */
	accessGuests: ClientAccessUser[];
	newGuest: string | null;
	onAdd: (email: string) => void;
	results: string[];
	rowEditing: GuestRowEditing;
}) => {
	const candidates: GuestCandidate[] = [
		...results.map((email) => ({ email, isNew: false })),
		...(newGuest ? [{ email: newGuest, isNew: true }] : []),
	];

	return (
		<>
			<AccessSection
				getKey={(candidate) => candidate.email}
				renderRow={({ email, isNew }) => (
					<AccessUserRow
						caption={isNew && t("enterprise.admin.guests.add")}
						onClick={() => onAdd(email)}
						user={{ value: email }}
					/>
				)}
				rows={candidates}
				title={t("catalog.share.share-toggle.access.new-guests")}
			/>
			<AccessSection
				getKey={guestKey}
				renderRow={(guest) => (
					<AccessUserRow
						roleControl={<GuestRoleControl guest={guest} rowEditing={rowEditing} />}
						user={guest}
					/>
				)}
				rows={accessGuests}
				title={t("catalog.share.share-toggle.access.guest-participants")}
			/>
		</>
	);
};

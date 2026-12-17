import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import {
	type DraftAccessUser,
	freeEditorSeats,
	hasFreeEditorSeat,
	seatsWithDrafts,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import {
	type EditorSeats,
	editorRoleAvailability,
	occupiesEditorSeat,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareEditorRoles";
import type { RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import t, { getCurrentLanguage } from "@ext/localization/locale/translate";

const editorSeatsHint = (seats: NonNullable<EditorSeats>) => {
	const free = freeEditorSeats(seats);
	const plural = new Intl.PluralRules(getCurrentLanguage()).select(free);
	const form = plural === "one" || plural === "few" ? plural : "many";
	const seatLabel = t(`enterprise-cloud.org-settings.billing.tariff.seats.${form}`);
	return t("catalog.share.share-toggle.access.editor-seats-hint", {
		seats: `${free} ${seatLabel}`,
		count: seats.count,
	});
};

/** Which roles the invite field and each person's row may take, given the editor seats the drafts already reserve. */
export const editorRoleStates = ({
	allOrganizationMembers,
	canAssignEditorSeats,
	canManageCloudEditors,
	draftUsers,
	editorSeats,
	foundMembers,
	isCloud,
	onAddSeats,
	query,
}: {
	allOrganizationMembers: GesCloudMember[];
	canAssignEditorSeats: boolean;
	canManageCloudEditors: boolean;
	draftUsers: DraftAccessUser[];
	editorSeats: EditorSeats;
	/** Organization members the search found. */
	foundMembers: GesCloudMember[];
	isCloud: boolean;
	onAddSeats: () => void;
	query: string;
}) => {
	const isEditor = (email: string) => occupiesEditorSeat(editorSeats, email);
	const effectiveSeats = seatsWithDrafts(editorSeats, draftUsers);
	const allEditorSeatsOccupied = Boolean(editorSeats && !hasFreeEditorSeat(editorSeats));
	const allAvailableSeatsReserved = Boolean(effectiveSeats && !hasFreeEditorSeat(effectiveSeats));
	const canChooseCloudEditorRole =
		isCloud &&
		(hasFreeEditorSeat(editorSeats) ||
			(Boolean(query.trim()) && foundMembers.some(({ email }) => isEditor(email))));
	const showManagedHint = !isCloud && (!canManageCloudEditors || allEditorSeatsOccupied);
	const inviteSeatLimit =
		isCloud && canManageCloudEditors && editorSeats && allEditorSeatsOccupied
			? {
					count: editorSeats.count,
					used: editorSeats.editors.length,
					onAddSeats,
				}
			: undefined;
	const organizationEditorRequired = t("catalog.share.share-toggle.access.organization-editor-required");
	const editorLicenseRequired = t("catalog.share.share-toggle.access.editor-license-required");
	const invitationRoleState = (email: string) => {
		const seats = seatsWithDrafts(editorSeats, draftUsers, email);
		if (!seats) return { disabled: true, hint: organizationEditorRequired };
		if (!hasFreeEditorSeat(seats))
			return {
				disabled: true,
				hint: t("catalog.share.share-toggle.access.all-editor-seats-occupied", { count: seats.count }),
			};
		return { disabled: false, hint: editorSeatsHint(seats) };
	};
	const getEditorRoleState = (email: string) => {
		if (draftUsers.some((user) => user.isInvitation && normalizeEmail(user.value) === normalizeEmail(email)))
			return invitationRoleState(email);
		const availability = editorRoleAvailability({
			email,
			seats: seatsWithDrafts(editorSeats, draftUsers, email),
			members: allOrganizationMembers,
			canAssignEditorSeats,
		});
		if (availability === "existing") return { disabled: false, hint: undefined };
		if (isCloud) return { disabled: true, hint: organizationEditorRequired };
		return { disabled: availability !== "available", hint: editorLicenseRequired };
	};
	const getInviteRoleState = (value: RoleId) => {
		if (value === "reader") return { disabled: false, hint: undefined };
		if (isCloud) {
			if (!editorSeats) return { disabled: true, hint: organizationEditorRequired };
			if (!canChooseCloudEditorRole)
				return {
					disabled: true,
					hint: t("catalog.share.share-toggle.access.all-editor-seats-occupied", {
						count: editorSeats.count,
					}),
				};
			return {
				disabled: false,
				hint: value === "editor" && !allEditorSeatsOccupied ? editorSeatsHint(editorSeats) : undefined,
			};
		}
		// Groups take any role; a person without an editor license still becomes a reader.
		const canPeopleGetEditorRole = canAssignEditorSeats && Boolean(editorSeats) && !allAvailableSeatsReserved;
		return {
			disabled: false,
			hint: canPeopleGetEditorRole
				? editorLicenseRequired
				: t("catalog.share.share-toggle.access.editors-license-note"),
		};
	};

	return {
		allEditorSeatsOccupied,
		canChooseCloudEditorRole,
		getEditorRoleState,
		getInviteRoleState,
		inviteSeatLimit,
		showManagedHint,
	};
};

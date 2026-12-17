import type { GesCloudMember } from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import { normalizeEmail } from "./normalizeEmail";

export type EditorSeats = { count: number; editors: string[] } | null;

export const occupiesEditorSeat = (seats: EditorSeats, email: string) =>
	Boolean(seats?.editors.some((editor) => normalizeEmail(editor) === normalizeEmail(email)));

export const isOrganizationMember = (members: GesCloudMember[], email: string) =>
	members.some((member) => normalizeEmail(member.email) === normalizeEmail(email));

export const editorRoleAvailability = ({
	email,
	seats,
	members,
	canAssignEditorSeats,
}: {
	email: string;
	seats: EditorSeats;
	members: GesCloudMember[];
	canAssignEditorSeats: boolean;
}): "existing" | "available" | "full" | "required" => {
	if (occupiesEditorSeat(seats, email)) return "existing";
	if (!canAssignEditorSeats || !isOrganizationMember(members, email) || !seats) return "required";
	return seats.editors.length < seats.count ? "available" : "full";
};

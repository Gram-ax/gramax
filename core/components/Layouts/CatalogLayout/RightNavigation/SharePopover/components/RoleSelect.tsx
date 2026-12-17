import { cn } from "@core-ui/utils/cn";
import {
	getRoleName,
	REPOSITORY_USER_ROLES,
	type RoleId,
} from "@ext/enterprise/components/admin/settings/components/roles/Access";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { Divider } from "@ui-kit/Divider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactNode, useRef } from "react";

type CatalogRole = Exclude<(typeof REPOSITORY_USER_ROLES)[number], "reviewer">;

// A reviewer needs the branches they review, and the popover has no branch picker.
const catalogRoles = REPOSITORY_USER_ROLES.filter((role): role is CatalogRole => role !== "reviewer");

const RoleOption = ({ hint, role }: { hint?: ReactNode; role: CatalogRole }) => {
	const roleLabel: TranslationKey = `catalog.share.share-toggle.access.role-${role}-hint`;

	return (
		<span className="flex flex-col items-start">
			<span className="text-xs">{getRoleName(role)}</span>
			<span className="text-xs text-muted-foreground">{hint ?? t(roleLabel)}</span>
		</span>
	);
};

export type GetRoleState = (role: CatalogRole) => { disabled: boolean; hint?: ReactNode };

type SeatLimit = {
	count: number;
	used: number;
	onAddSeats: () => void;
};

const RoleSelectContent = ({
	getRoleState,
	onCloseAutoFocus,
	onRemove,
	seatLimit,
	showManagedHint,
}: {
	getRoleState: GetRoleState;
	onCloseAutoFocus: () => void;
	onRemove?: () => void;
	seatLimit?: SeatLimit;
	showManagedHint: boolean;
}) => (
	<SelectContent className="w-[240px] max-w-[calc(100vw-2rem)]" onCloseAutoFocus={onCloseAutoFocus}>
		{showManagedHint && (
			<>
				<p className="whitespace-normal px-2 py-1 text-xs text-muted-foreground">
					{t("catalog.share.share-toggle.access.editor-licenses-managed-by-admin")}
				</p>
				<Divider />
			</>
		)}
		{catalogRoles.map((role) => {
			const state = getRoleState(role);
			const showAddSeat = seatLimit && role === "editor" && state.disabled;
			const option = (
				<SelectItem
					className={cn("text-xs", showAddSeat && "pr-0")}
					disabled={state.disabled}
					key={role}
					value={role}
				>
					<RoleOption hint={state.hint} role={role} />
				</SelectItem>
			);
			if (!showAddSeat) return option;
			return (
				<div className="flex items-end gap-1" key={role}>
					{option}
					<SelectItem className="shrink-0 px-1 text-xs font-medium" value="add-seat">
						<span aria-hidden="true">· </span>
						{t("catalog.share.share-toggle.access.add-seat")}
					</SelectItem>
				</div>
			);
		})}
		{seatLimit && (
			<>
				<Divider />
				<SelectItem className="text-xs" value="add-seats">
					<span className="font-medium">{t("catalog.share.share-toggle.access.add-seats")}</span>
					<span className="text-muted-foreground">
						{" · "}
						{t("catalog.share.share-toggle.access.editors-count", {
							used: seatLimit.used,
							count: seatLimit.count,
						})}
					</span>
				</SelectItem>
			</>
		)}
		{onRemove && (
			<>
				<Divider />
				<SelectItem className="text-status-error-fg text-xs" value="remove">
					{t("catalog.share.share-toggle.access.remove")}
				</SelectItem>
			</>
		)}
	</SelectContent>
);

/** The role picker of a row and of the invite field; `onRemove` adds the "Remove" item. */
export const RoleSelect = ({
	ariaLabel,
	className,
	disabled,
	getRoleState,
	onOpenChange,
	onRemove,
	onRoleChange,
	open,
	role,
	seatLimit,
	showManagedHint,
}: {
	ariaLabel: string;
	className?: string;
	disabled: boolean;
	getRoleState: GetRoleState;
	onOpenChange?: (open: boolean) => void;
	onRemove?: () => void;
	onRoleChange: (role: RoleId) => void;
	open?: boolean;
	role: RoleId;
	seatLimit?: SeatLimit;
	showManagedHint: boolean;
}) => {
	const afterClose = useRef<() => void>();

	return (
		<Select
			disabled={disabled}
			onOpenChange={onOpenChange}
			onValueChange={(value) => {
				if (value === "add-seat" || value === "add-seats") {
					afterClose.current = seatLimit?.onAddSeats;
					return;
				}
				if (value === "remove") onRemove?.();
				else onRoleChange(value as RoleId);
			}}
			open={open}
			value={role}
		>
			<SelectTrigger
				aria-label={ariaLabel}
				className={cn(
					"w-auto min-w-0 max-w-full gap-2 whitespace-nowrap !text-xs !border-0 !bg-transparent !shadow-none hover:!bg-secondary-bg-hover focus-visible:!shadow-none",
					className,
				)}
			>
				<SelectValue>
					<TextOverflowTooltip className="block">{getRoleName(role)}</TextOverflowTooltip>
				</SelectValue>
			</SelectTrigger>
			<RoleSelectContent
				getRoleState={getRoleState}
				onCloseAutoFocus={() => {
					const onAddSeats = afterClose.current;
					afterClose.current = undefined;
					onAddSeats?.();
				}}
				onRemove={onRemove}
				seatLimit={seatLimit}
				showManagedHint={showManagedHint}
			/>
		</Select>
	);
};

import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import t from "@ext/localization/locale/translate";
import { ConfirmMenuItem, type ConfirmOptions } from "@ui-kit/ConfirmPopover";
import { Counter } from "@ui-kit/Counter";
import { Icon } from "@ui-kit/Icon";
import { type ComponentProps, forwardRef } from "react";

export type DeleteItemProps = Omit<ComponentProps<typeof ConfirmMenuItem>, "confirm" | "onConfirm" | "children"> & {
	buttonText?: string;
	/** How many items the deletion acts on, shown after the text as in the other bulk deletions. */
	count?: number;
	isLoading?: boolean;
	confirm?: ConfirmOptions | (() => ConfirmOptions | null);
	onConfirm: () => unknown;
};

/** The ref and other props reach the menu item, so `DisabledReason` can disable it and anchor its tooltip. */
const DeleteItem = forwardRef<HTMLDivElement, DeleteItemProps>(
	({ buttonText = t("delete"), count, isLoading, confirm, onConfirm, ...props }, ref) => (
		<ConfirmMenuItem confirm={confirm} onConfirm={onConfirm} ref={ref} type="danger" {...props}>
			{isLoading ? <SpinnerLoader height={14} width={14} /> : <Icon icon="trash" />}
			{buttonText}
			{count !== undefined && (
				<Counter className="tabular-nums p-0 min-w-0" variant="text">
					{count}
				</Counter>
			)}
		</ConfirmMenuItem>
	),
);

export default DeleteItem;

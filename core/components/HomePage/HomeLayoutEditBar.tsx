import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import t from "@ext/localization/locale/translate";
import { Button, type ButtonProps, LoadingButtonTemplate } from "@ui-kit/Button";
import { type ConfirmOptions, ConfirmPopover } from "@ui-kit/ConfirmPopover";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { createPortal } from "react-dom";
import { useHomeLayoutEditBarSlot } from "./HomeLayoutEditBarSlot";
import HomeLayoutExitPopover from "./HomeLayoutExitPopover";
import type { HomeLayoutEditScope } from "./utils/homeLayoutTypes";
import type { WidgetKind } from "./utils/widgetMutations";
import AddWidgetMenu from "./widgets/AddWidgetMenu";

interface HomeLayoutEditBarProps {
	editScope: HomeLayoutEditScope | null;
	onCancel: () => void;
	onSave: () => void;
	onSaveOnExit?: () => void;
	hasUnsavedChanges?: boolean;
	saveConfirmation?: ConfirmOptions;
	onAddSection?: () => void;
	onAddWidget?: (kind: WidgetKind) => void;
	isSaving?: boolean;
}

interface ConfirmableButtonProps extends Omit<ButtonProps, "onClick"> {
	confirmation?: ConfirmOptions;
	onClick: () => void;
}

const ConfirmableButton = ({ confirmation, onClick, ...buttonProps }: ConfirmableButtonProps) => {
	if (!confirmation) return <Button {...buttonProps} onClick={onClick} />;

	return (
		<ConfirmPopover {...confirmation} onConfirm={onClick}>
			<Button {...buttonProps} />
		</ConfirmPopover>
	);
};

const HomeLayoutEditBar = ({
	editScope,
	onCancel,
	onSave,
	onSaveOnExit = onSave,
	hasUnsavedChanges = false,
	saveConfirmation,
	onAddSection,
	onAddWidget,
	isSaving = false,
}: HomeLayoutEditBarProps) => {
	const slot = useHomeLayoutEditBarSlot()?.slot;
	const compactActions = useMediaQuery("(max-width: 639px)");
	if (!editScope || !slot) return null;

	const title = editScope === "personal" ? t("editing-personal-homepage-view") : t("editing-shared-homepage-view");
	const scopeIcon = editScope === "personal" ? "user-round" : "users";
	return createPortal(
		<div className="flex min-w-0 flex-1 items-center gap-2">
			<div className="flex min-w-0 flex-1 items-center gap-2.5">
				{compactActions ? (
					<Tooltip>
						<TooltipTrigger asChild>
							<span className="flex shrink-0">
								<Icon className="text-muted" icon={scopeIcon} size="sm" />
								<span className="sr-only">{title}</span>
							</span>
						</TooltipTrigger>
						<TooltipContent>{title}</TooltipContent>
					</Tooltip>
				) : (
					<>
						<Icon className="shrink-0 text-muted" icon={scopeIcon} size="sm" />
						<TextOverflowTooltip className="text-sm font-medium">{title}</TextOverflowTooltip>
					</>
				)}
			</div>

			<div className="flex shrink-0 items-center gap-2">
				{onAddWidget && (
					<AddWidgetMenu align="end" disabled={isSaving} onSelect={onAddWidget} side="bottom">
						<Button endIcon="chevron-down" size="sm" startIcon="plus" variant="outline">
							{t("add-widget")}
						</Button>
					</AddWidgetMenu>
				)}
				<Button
					aria-label={t("add-section")}
					className={compactActions ? "size-8 p-0" : undefined}
					disabled={!onAddSection || isSaving}
					onClick={onAddSection}
					size="sm"
					startIcon="plus"
					title={compactActions ? t("add-section") : undefined}
					variant="outline"
				>
					{compactActions ? undefined : t("add-section")}
				</Button>
				<HomeLayoutExitPopover
					hasUnsavedChanges={hasUnsavedChanges}
					isSaving={isSaving}
					onDiscard={onCancel}
					onSave={onSaveOnExit}
				>
					<Button
						aria-label={t("exit")}
						className={compactActions ? "size-8 p-0" : undefined}
						disabled={isSaving}
						size="sm"
						title={compactActions ? t("exit") : undefined}
						variant="ghost"
					>
						{compactActions ? <Icon icon="x" size="sm" /> : t("exit")}
					</Button>
				</HomeLayoutExitPopover>
				{isSaving ? (
					<LoadingButtonTemplate
						aria-label={t("save")}
						className={compactActions ? "size-8 p-0" : "[&>div]:flex-row-reverse"}
						size="sm"
						text={compactActions ? undefined : t("save")}
					/>
				) : (
					<ConfirmableButton
						aria-label={t("save")}
						className={compactActions ? "size-8 p-0" : undefined}
						confirmation={saveConfirmation}
						onClick={onSave}
						size="sm"
						title={compactActions ? t("save") : undefined}
					>
						{compactActions ? <Icon icon="check" size="sm" /> : t("save")}
					</ConfirmableButton>
				)}
			</div>
		</div>,
		slot,
	);
};

export default HomeLayoutEditBar;

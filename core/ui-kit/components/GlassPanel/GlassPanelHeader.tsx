import t from "@ext/localization/locale/translate";
import { FloatingIconButton } from "@ui-kit/FloatingPanel/components/FloatingIconButton";
import {
	GlassPanelHeader as UiKitGlassPanelHeader,
	type GlassPanelHeaderProps as UiKitGlassPanelHeaderProps,
} from "ics-ui-kit/components/glass-panel";
import { forwardRef } from "react";

export interface GlassPanelHeaderProps extends UiKitGlassPanelHeaderProps {
	onClose?: () => void;
}

export const GlassPanelHeader = forwardRef<HTMLDivElement, GlassPanelHeaderProps>((props, ref) => {
	const { actions, onClose, ...otherProps } = props;
	return (
		<UiKitGlassPanelHeader
			actions={
				<>
					{actions}
					{onClose && (
						<FloatingIconButton
							aria-label={t("close")}
							className="stroke-[1.75px]"
							data-testid="floating-panel-close"
							icon="x"
							onClick={onClose}
							size="md"
						/>
					)}
				</>
			}
			ref={ref}
			{...otherProps}
		/>
	);
});

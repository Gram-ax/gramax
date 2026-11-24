import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import t from "@ext/localization/locale/translate";
import { LoadingButtonTemplate } from "@ui-kit/Button";
import { type ComponentProps, forwardRef } from "react";

type SaveButtonProps = ComponentProps<typeof Button> & {
	isSaving?: boolean;
};

export const SaveButton = forwardRef<HTMLButtonElement, SaveButtonProps>(({ isSaving, disabled, ...rest }, ref) => {
	const { locked, hint } = useSettingsWriteLock();
	if (isSaving) return <LoadingButtonTemplate ref={ref} text={t("enterprise.admin.saving")} />;

	return (
		<WithTooltip tooltip={hint}>
			<Button disabled={disabled || locked} ref={ref} {...rest}>
				{t("save")}
			</Button>
		</WithTooltip>
	);
});

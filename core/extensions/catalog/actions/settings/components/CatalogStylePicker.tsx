import { ColorTilePicker } from "@components/Atoms/ColorTilePicker";
import Style from "@components/HomePage/Cards/model/Style";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { InlineTriggerButton } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTriggerButton } from "@ui-kit/Popover";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

export const CatalogStylePicker = ({
	value,
	onChange,
}: {
	value?: string | null;
	onChange: (value: string | null) => void;
}) => (
	<Popover>
		<PopoverTriggerButton
			className={cn("w-full justify-start pr-2.5 pl-3 py-1.5 font-normal", !value && "text-muted")}
			containerClassName="w-full justify-start"
			variant="outline"
		>
			<Icon className="shrink-0" icon="palette" />
			<TextOverflowTooltip>
				{t(
					value
						? (`catalog.style.${value}` as keyof typeof t)
						: "forms.catalog-edit-props.props.style.placeholder",
				)}
			</TextOverflowTooltip>
			<div className="flex items-center ml-auto">
				{value && <InlineTriggerButton className="shrink-0" onClick={() => onChange(null)} />}
				<Tooltip>
					<TooltipContent>{t("pick-random-value")}</TooltipContent>
					<TooltipTrigger asChild>
						<span>
							<InlineTriggerButton
								className="shrink-0"
								icon="dices"
								onClick={() => {
									const randomStyle = Object.values(Style).at(
										Math.floor(Math.random() * Object.values(Style).length),
									);
									onChange(randomStyle);
								}}
							/>
						</span>
					</TooltipTrigger>
				</Tooltip>
				<span className="text-muted pl-[5px] shrink-0 inline-flex items-center justify-center">
					<Icon icon="chevron-down" />
				</span>
			</div>
		</PopoverTriggerButton>
		<PopoverContent className="p-0 w-auto rounded-xl">
			<ColorTilePicker onChange={onChange} value={value as Style} />
		</PopoverContent>
	</Popover>
);

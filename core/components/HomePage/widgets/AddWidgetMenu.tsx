import t from "@ext/localization/locale/translate";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import { MenuItemRichTemplate } from "@ui-kit/MenuItem";
import type { ReactNode } from "react";
import type { WidgetKind } from "../utils/widgetMutations";
import { WIDGET_ICONS, WIDGET_KINDS, WIDGET_LABELS } from "./widgetRegistry";

interface AddWidgetMenuProps {
	children: ReactNode;
	onSelect: (kind: WidgetKind) => void;
	disabled?: boolean;
	side?: "top" | "bottom";
	align?: "start" | "center" | "end";
}

const AddWidgetMenu = ({ children, onSelect, disabled, side = "top", align = "center" }: AddWidgetMenuProps) => (
	<DropdownMenu>
		<DropdownMenuTrigger asChild disabled={disabled}>
			{children}
		</DropdownMenuTrigger>
		{/* the trigger sits in the home's scroll container: focusing it stops the smooth scroll to the added widget */}
		<DropdownMenuContent align={align} onCloseAutoFocus={(event) => event.preventDefault()} side={side}>
			<DropdownMenuGroup>
				{WIDGET_KINDS.map((kind) => (
					<DropdownMenuItem data-qa="qa-clickable" key={kind} onSelect={() => onSelect(kind)}>
						<MenuItemRichTemplate
							description={t(WIDGET_LABELS[kind].hint)}
							icon={WIDGET_ICONS[kind]}
							title={t(WIDGET_LABELS[kind].title)}
						/>
					</DropdownMenuItem>
				))}
			</DropdownMenuGroup>
		</DropdownMenuContent>
	</DropdownMenu>
);

export default AddWidgetMenu;

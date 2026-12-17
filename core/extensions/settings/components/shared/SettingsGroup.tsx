import type { ReactNode } from "react";
import { settingsDescriptionClassName } from "./SettingsRow";

export type SettingsGroupProps = {
	title?: ReactNode;
	description?: ReactNode;
	children: ReactNode;
};

export const SettingsGroup = ({ title, description, children }: SettingsGroupProps) => (
	<section className="flex flex-col pt-10 first:pt-2">
		{title && (
			<div className="flex flex-col gap-1">
				<h3 className="pb-1 text-base font-medium text-primary-fg">{title}</h3>
				{description && <p className={settingsDescriptionClassName}>{description}</p>}
			</div>
		)}
		<div className="flex flex-col">{children}</div>
	</section>
);

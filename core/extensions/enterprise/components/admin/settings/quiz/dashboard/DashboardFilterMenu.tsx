import Date from "@components/Atoms/Date";
import FilterDropdownTrigger from "@ext/enterprise/components/admin/settings/metrics/components/filters/FilterDropdownTrigger";
import t from "@ext/localization/locale/translate";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
} from "@ui-kit/Dropdown";
import { Fragment, type ReactNode } from "react";
import type { FormVersion } from "../analytics/types";

const ALL_VERSIONS = "all";

export interface FilterMenuSection {
	key: string;
	isActive: boolean;
	content: ReactNode;
}

interface VersionSectionProps {
	versions: FormVersion[];
	value: string | null;
	onChange: (hash: string | null) => void;
}

export const versionSection = ({ versions, value, onChange }: VersionSectionProps): FilterMenuSection | null => {
	if (versions.length < 2) return null;
	const newestFirst = [...versions].sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime());
	return {
		key: "version",
		isActive: value !== null,
		content: (
			<>
				<DropdownMenuLabel>{t("enterprise.admin.quiz.dashboard.version.title")}</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					onValueChange={(next) => onChange(next === ALL_VERSIONS ? null : next)}
					value={value ?? ALL_VERSIONS}
				>
					<DropdownMenuRadioItem value={ALL_VERSIONS}>
						{t("enterprise.admin.quiz.dashboard.version.all")}
					</DropdownMenuRadioItem>
					{newestFirst.map((version, index) => (
						<DropdownMenuRadioItem key={version.hash} value={version.hash}>
							<span>
								{t("enterprise.admin.quiz.dashboard.version.label")}{" "}
								<Date date={version.firstAnswerAt} short showTime />
							</span>
							{index === 0 && ` · ${t("enterprise.admin.quiz.dashboard.version.current")}`}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</>
		),
	};
};

interface DashboardFilterMenuProps {
	sections: (FilterMenuSection | null)[];
	disabled: boolean;
}

export const DashboardFilterMenu = ({ sections, disabled }: DashboardFilterMenuProps) => {
	const shown = sections.filter((section): section is FilterMenuSection => section !== null);
	if (!shown.length) return null;
	return (
		<DropdownMenu>
			<FilterDropdownTrigger disabled={disabled} hasActiveFilters={shown.some((section) => section.isActive)} />
			<DropdownMenuContent align="start" className="min-w-56 max-w-sm font-sans font-normal">
				{shown.map((section, index) => (
					<Fragment key={section.key}>
						{index > 0 && <DropdownMenuSeparator />}
						{section.content}
					</Fragment>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

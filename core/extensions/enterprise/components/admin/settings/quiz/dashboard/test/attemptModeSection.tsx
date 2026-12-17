import t from "@ext/localization/locale/translate";
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@ui-kit/Dropdown";
import type { AttemptMode } from "../../analytics/types";
import type { FilterMenuSection } from "../DashboardFilterMenu";

const MODES: AttemptMode[] = ["last", "first", "best", "all"];

const base = "enterprise.admin.quiz.dashboard.test.mode";

export const attemptModeSection = (value: AttemptMode, onChange: (mode: AttemptMode) => void): FilterMenuSection => ({
	key: "attempt",
	isActive: value !== "last",
	content: (
		<>
			<DropdownMenuLabel>{t(`${base}.label`)}</DropdownMenuLabel>
			<DropdownMenuRadioGroup onValueChange={(next) => onChange(next as AttemptMode)} value={value}>
				{MODES.map((mode) => (
					<DropdownMenuRadioItem key={mode} value={mode}>
						{t(`${base}.${mode}`)}
					</DropdownMenuRadioItem>
				))}
			</DropdownMenuRadioGroup>
		</>
	),
});

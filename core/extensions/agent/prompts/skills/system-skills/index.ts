import { getExecutingEnvironment } from "@app/resolveModule/env";
import { calendarSkill } from "./calendar";
import { commentsSkill } from "./comments";
import { diagramsSkill } from "./diagrams";
import { mailSkill } from "./mail";
import { planningSkill } from "./planning";
import { propertiesSkill } from "./properties";
import { skillsSkill } from "./skills";
import { tablesSkill } from "./tables";
import { viewsSkill } from "./views";

export const isDesktopSkillsAvailable = getExecutingEnvironment() === "tauri";

export const systemSkills = [
	diagramsSkill,
	commentsSkill,
	tablesSkill,
	propertiesSkill,
	viewsSkill,
	skillsSkill,
	planningSkill,
	...(isDesktopSkillsAvailable ? [calendarSkill, mailSkill] : []),
];

import t from "@ext/localization/locale/translate";
import type { ItemFlag } from "../../analytics/itemStats";

export const flagLabel = (flag: ItemFlag): string => t(`enterprise.admin.quiz.dashboard.test.flag.${flag}`);

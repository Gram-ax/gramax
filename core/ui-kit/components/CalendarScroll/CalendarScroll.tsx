import type UiLanguage from "@ext/localization/core/model/Language";
import { useSetting } from "@ext/settings/logic/hooks";
import { locales } from "@ui-kit/Calendar/Calendar";
import {
	CalendarScroll as CalendarScrollComponent,
	type CalendarScrollProps as UiKitCalendarScrollProps,
} from "ics-ui-kit/components/calendar-scroll";

export type CalendarScrollProps = UiKitCalendarScrollProps & { locale?: UiLanguage };

export const CalendarScroll = ({ locale, ...props }: CalendarScrollProps) => {
	const [language] = useSetting("general.language");
	return <CalendarScrollComponent {...(props as UiKitCalendarScrollProps)} locale={locales[locale || language]} />;
};

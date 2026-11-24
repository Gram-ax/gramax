import { breakpointClassNames } from "@components/HomePage/Components/breakpointClassNames";
import TopMenuWrapper, {
	TopMenuLeftSide,
	TopMenuRightSide,
} from "@components/HomePage/TopMenu/Components/TopMenuWrapper";
import { useBreakpoint } from "@core-ui/hooks/useBreakpoint";
import { cn } from "@core-ui/utils/cn";
import SwitchUiLanguageMenu from "@ext/localization/actions/SwitchUiLanguageMenu";
import type UiLanguage from "@ext/localization/core/model/UiLanguage";
import { browserLanguage, defaultLanguage } from "@ext/localization/core/model/UiLanguage";
import Theme from "@ext/Theme/Theme";
import { useEffect, useState } from "react";
import { HomeLogoImage } from "./Atoms/HomeLogoImage";

const gesCloudNotFoundLocale: Record<
	UiLanguage,
	{ title: string; heading: string; description: string; languageName: string; changeLanguage: string }
> = {
	en: {
		title: "404: This page could not be found.",
		heading: "Page Not Found",
		description: "The page you're looking for does not exist or has been moved",
		languageName: "English",
		changeLanguage: "Change language",
	},
	ru: {
		title: "404: Страница не найдена",
		heading: "Страница не найдена",
		description: "Страница, которую вы ищете, не существует или была перемещена",
		languageName: "Русский",
		changeLanguage: "Сменить язык",
	},
};

export const GesCloudNotFoundPage = () => {
	const [language, setLanguage] = useState(() => browserLanguage() ?? defaultLanguage);
	const locale = gesCloudNotFoundLocale[language];
	const breakpoint = useBreakpoint();
	const theme = document.documentElement.classList.contains(Theme.dark) ? Theme.dark : Theme.light;

	useEffect(() => {
		document.documentElement.lang = language;
		document.title = locale.title;
	}, [language, locale]);

	return (
		<div
			className={cn(
				"flex h-dvh flex-col bg-primary-bg font-[Roboto,sans-serif]",
				"[&_.top-menu]:mx-auto [&_.top-menu]:w-full",
				breakpointClassNames[breakpoint],
			)}
		>
			<TopMenuWrapper>
				<TopMenuLeftSide>
					<HomeLogoImage theme={theme} />
				</TopMenuLeftSide>
				<TopMenuRightSide>
					<SwitchUiLanguageMenu
						current={language}
						getLabel={(l) => gesCloudNotFoundLocale[l].languageName}
						onChange={setLanguage}
						size="lg"
						tooltip={locale.changeLanguage}
					/>
				</TopMenuRightSide>
			</TopMenuWrapper>
			<main className="flex flex-1 flex-col items-center justify-center gap-2.5 px-4 text-center">
				<h1 className="text-2xl font-semibold sm:text-lg">{locale.heading}</h1>
				<div className="text-base text-muted sm:text-sm font-normal">{locale.description}</div>
			</main>
		</div>
	);
};

import useMediaQuery from "@core-ui/hooks/useMediaQuery";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

const PHONE_QUERY = "(max-width: 767px)";
const NARROW_QUERY = "(max-width: 1023px)";
const PHONE_SLIDE_MS = 300;

export type PhoneScreen = "list" | "search" | "page";

const usePreviousValue = <T>(value: T) => {
	const [values, setValues] = useState({ current: value, previous: value });
	if (values.current !== value) setValues({ current: value, previous: values.current });
	return values.current === value ? values.previous : values.current;
};

const usePhoneSlide = (phoneScreen: PhoneScreen, isLeavingSearch: boolean) => {
	const [isSliding, setIsSliding] = useState(false);

	useEffect(() => {
		if (phoneScreen === "search" || isLeavingSearch) return;
		setIsSliding(true);
		const timer = window.setTimeout(() => setIsSliding(false), PHONE_SLIDE_MS);
		return () => window.clearTimeout(timer);
	}, [phoneScreen, isLeavingSearch]);

	return isSliding;
};

type UseSettingsWindowSidebarParams = { isSearching: boolean; startOnPage: boolean };

export const useIsSettingsPhone = () => useMediaQuery(PHONE_QUERY);

export const useSettingsWindowSidebar = ({ isSearching, startOnPage }: UseSettingsWindowSidebarParams) => {
	const isPhone = useIsSettingsPhone();
	const isNarrow = useMediaQuery(NARROW_QUERY);
	const [isPinned, setIsPinned] = useState(!isNarrow);
	const [isPageOpen, setIsPageOpen] = useState(startOnPage);

	useEffect(() => setIsPinned(!isNarrow), [isNarrow]);

	const togglePinned = useCallback(() => setIsPinned((pinned) => !pinned), []);
	const onNavigate = useCallback(() => setIsPageOpen(true), []);
	const backToList = useCallback(() => setIsPageOpen(false), []);
	const phoneScreen: PhoneScreen = isSearching ? "search" : isPageOpen ? "page" : "list";
	const isLeavingSearch = usePreviousValue(phoneScreen) === "search";
	const isSliding = usePhoneSlide(phoneScreen, isLeavingSearch);

	return { isPhone, isPinned, togglePinned, phoneScreen, isLeavingSearch, isSliding, onNavigate, backToList };
};

export type SettingsWindowSidebarState = ReturnType<typeof useSettingsWindowSidebar>;

const SettingsWindowSidebarContext = createContext<SettingsWindowSidebarState | null>(null);

export const SettingsWindowSidebarProvider = SettingsWindowSidebarContext.Provider;

export const useSettingsWindowSidebarState = () => useContext(SettingsWindowSidebarContext);

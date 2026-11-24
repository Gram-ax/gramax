import ContinueInBrowser from "@components/Pages/components/ContinueInBrowser";
import { useState } from "react";
import App from "./App";

export const AppDesktopGuard = () => {
	const [isOpenInDesktop, setIsOpenInDesktop] = useState(window.desktopOpened || false);

	return isOpenInDesktop ? <ContinueInBrowser onContinue={() => setIsOpenInDesktop(false)} /> : <App />;
};

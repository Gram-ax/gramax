import { createContext, useContext } from "react";

const SettingsNavigateContext = createContext<() => void>(() => {});

export const SettingsNavigateProvider = SettingsNavigateContext.Provider;

export const useSettingsNavigate = () => useContext(SettingsNavigateContext);

import type { CatalogLogo } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import { useCatalogLogo, useGetCatalogLogoSrc } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import type ContextService from "@core-ui/ContextServices/ContextService";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { createContext, type ReactElement, useCallback, useContext, useMemo, useState } from "react";

interface CatalogLogoInterface {
	isLoadingLight: boolean;
	isLoadingDark: boolean;
	darkLogo: string;
	lightLogo: string;
	refreshState: () => Promise<void>;
	refreshLogo: () => void;
	logo: CatalogLogo;
}

const CatalogLogoContext = createContext<CatalogLogoInterface>(undefined);

class CatalogLogoService implements ContextService {
	Init({ children }: { children: ReactElement }): ReactElement {
		const linkName = useCatalogPropsStore((state) => state.data?.link?.name);
		const [key, setKey] = useState(0);

		const refreshLogo = useCallback(() => setKey((k) => k + 1), []);

		const { isLoadingDark, isLoadingLight, lightLogo, darkLogo, refreshState } = useCatalogLogo(linkName);
		const { logo } = useGetCatalogLogoSrc(linkName, [key]);

		const value = useMemo(
			() => ({ isLoadingDark, isLoadingLight, lightLogo, darkLogo, refreshState, logo, refreshLogo }),
			[isLoadingDark, isLoadingLight, lightLogo, darkLogo, refreshState, logo, refreshLogo],
		);

		return <CatalogLogoContext.Provider value={value}>{children}</CatalogLogoContext.Provider>;
	}

	value() {
		return useContext(CatalogLogoContext);
	}
}

export default new CatalogLogoService();

import type { TitledLink } from "@ext/navigation/NavigationLinks";
import { createContext, useContext } from "react";

export const ReaderCommentsLinkContext = createContext<TitledLink | null>(null);

export const useReaderCommentsLink = (): TitledLink | null => useContext(ReaderCommentsLinkContext);

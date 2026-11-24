import { transliterate } from "@core-ui/languageConverter/transliterate";

export const getRepositoryNameByTitle = (title: string) => transliterate(title, { kebab: true });

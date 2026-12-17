import { zodResolver } from "@hookform/resolvers/zod";
import { getSelectStorageFormSchema } from "./SelectSourceFormSchema";
import SourceType from "./SourceType";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

describe("storage selection form validation", () => {
	it.each([
		["init", SourceType.gitLab, "group"],
		["clone", SourceType.gitLab, "repository"],
		["init", SourceType.git, "repository"],
	] as const)("validates %s with %s as a %s selection", async (mode, sourceType, field) => {
		const resolver = zodResolver(getSelectStorageFormSchema(mode, sourceType));
		const { errors } = await resolver({ sourceKey: "storage" }, undefined, {
			fields: {},
			shouldUseNativeValidation: false,
		});

		expect(errors).toHaveProperty("repository.message", `forms.clone-repo.errors.${field}`);
	});

	it("accepts a selected GitLab group", () => {
		const schema = getSelectStorageFormSchema("init", SourceType.gitLab);
		const result = schema.safeParse({ sourceKey: "storage", repository: { path: "parent/group" } });

		expect(result.success).toBe(true);
	});
});

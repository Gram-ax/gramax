import Path from "@core/FileProvider/Path/Path";
import Theme from "@ext/Theme/Theme";
import deleteLogo from "./deleteLogo";

const deleteLogos = async (props: { logo?: string; logo_dark?: string }, themes: Theme[]) => {
	const deleteFile = jest.fn().mockResolvedValue(undefined);
	const workspace = {
		getBaseCatalog: jest.fn().mockResolvedValue({
			props,
			getRootCategoryDirectoryPath: () => new Path("/catalog"),
		}),
		getFileProvider: () => ({ delete: deleteFile }),
	};
	Reflect.set(deleteLogo, "_app", { wm: { current: () => workspace } });

	await deleteLogo.do({ catalogName: "Catalog", themes });

	return deleteFile;
};

describe("catalog/logo/delete command", () => {
	it("deletes the file of the requested theme", async () => {
		const deleteFile = await deleteLogos({ logo: "logo.svg", logo_dark: "logo_dark.svg" }, [Theme.dark]);

		expect(deleteFile.mock.calls).toEqual([[new Path("/catalog/logo_dark.svg")]]);
	});

	it("keeps the file when the other theme still points at it", async () => {
		const deleteFile = await deleteLogos({ logo: "logo.svg", logo_dark: "logo.svg" }, [Theme.dark]);

		expect(deleteFile).not.toHaveBeenCalled();
	});

	it("deletes a file both themes share once both of them are replaced", async () => {
		const deleteFile = await deleteLogos({ logo: "logo.svg", logo_dark: "logo.svg" }, [Theme.light, Theme.dark]);

		expect(deleteFile.mock.calls).toEqual([[new Path("/catalog/logo.svg")]]);
	});

	it("leaves an icon logo alone", async () => {
		const deleteFile = await deleteLogos({ logo: "icon:book" }, [Theme.light]);

		expect(deleteFile).not.toHaveBeenCalled();
	});
});

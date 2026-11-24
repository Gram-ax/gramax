import withObjectUrl from "@core-ui/utils/withObjectUrl";
import t from "@ext/localization/locale/translate";
import type { ImageDimensions } from "@ext/wordExport/options/WordTypes";

const getImageSizeFromImageData = async (
	imageBuffer: Buffer,
	maxWidth?: number,
	maxHeight?: number,
): Promise<ImageDimensions> => {
	return withObjectUrl(imageBuffer instanceof Blob ? imageBuffer : new Blob([imageBuffer]), (imageUrl) => {
		const img = new Image();

		return new Promise<ImageDimensions>((resolve, reject) => {
			img.onload = () => {
				let width = img.width;
				let height = img.height;

				if (width > maxWidth) {
					const ratio = maxWidth / width;
					width = maxWidth;
					height = height * ratio;
				}
				if (height > maxHeight) {
					const ratio = maxHeight / height;
					height = maxHeight;
					width = width * ratio;
				}
				resolve({ width, height });
			};
			img.onerror = () => reject(new Error(t("word.error.load-image-error")));
			img.src = imageUrl;
		});
	});
};

export default getImageSizeFromImageData;

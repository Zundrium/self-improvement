import {
	MAX_NUTRITION_IMAGE_DATA_URL_LENGTH,
	MAX_NUTRITION_THUMBNAIL_DATA_URL_LENGTH
} from '$lib/local/nutrition';
import { decodeGalleryImage } from './camera';

type EncodingTarget = { longestSide: number; maxLength: number };

/** The sharp version is only sent for analysis; the other two are saved with the meal. */
export type EncodedPhoto = {
	analysisDataUrl: string;
	imageDataUrl: string;
	thumbnailDataUrl: string;
};

const ANALYSIS: EncodingTarget = { longestSide: 1600, maxLength: 700 * 1024 };
const STORED: EncodingTarget = {
	longestSide: 1200,
	maxLength: MAX_NUTRITION_IMAGE_DATA_URL_LENGTH
};
const THUMBNAIL: EncodingTarget = {
	longestSide: 256,
	maxLength: MAX_NUTRITION_THUMBNAIL_DATA_URL_LENGTH
};
const SCALES = [1, 0.85, 0.7, 0.55, 0.4];
const QUALITIES = [0.82, 0.72, 0.62, 0.52];

export function encodePhotoFile(file: File): Promise<EncodedPhoto> {
	return decodeGalleryImage(
		typeof globalThis.createImageBitmap === 'function'
			? async () => {
					const bitmap = await createImageBitmap(file);
					try {
						return encodePhoto(bitmap, bitmap.width, bitmap.height);
					} finally {
						bitmap.close();
					}
				}
			: undefined,
		async () => {
			const objectUrl = URL.createObjectURL(file);
			try {
				const image = document.createElement('img');
				image.src = objectUrl;
				await image.decode();
				return encodePhoto(image, image.naturalWidth, image.naturalHeight);
			} finally {
				URL.revokeObjectURL(objectUrl);
			}
		}
	);
}

export function encodePhoto(
	source: CanvasImageSource,
	sourceWidth: number,
	sourceHeight: number
): EncodedPhoto {
	if (!sourceWidth || !sourceHeight) throw new Error('The photo was empty.');
	const encode = (target: EncodingTarget) =>
		encodeWithin(source, sourceWidth, sourceHeight, target);
	return {
		analysisDataUrl: encode(ANALYSIS),
		imageDataUrl: encode(STORED),
		thumbnailDataUrl: encode(THUMBNAIL)
	};
}

function encodeWithin(
	source: CanvasImageSource,
	sourceWidth: number,
	sourceHeight: number,
	{ longestSide, maxLength }: EncodingTarget
) {
	const fit = Math.min(1, longestSide / Math.max(sourceWidth, sourceHeight));
	for (const scale of SCALES) {
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(sourceWidth * fit * scale));
		canvas.height = Math.max(1, Math.round(sourceHeight * fit * scale));
		const context = canvas.getContext('2d');
		if (!context) throw new Error('This browser cannot prepare the photo.');
		context.drawImage(source, 0, 0, canvas.width, canvas.height);
		for (const quality of QUALITIES) {
			const result = canvas.toDataURL('image/jpeg', quality);
			if (result.length <= maxLength) return result;
		}
	}
	throw new Error('The photo could not be reduced to a safe upload size.');
}

import { expect, it } from 'vitest';
import { encodePhotoFile } from '../../src/routes/nutrition/track/photo-encoding';

it('encodes a sharp, a stored and a thumbnail version within their limits', async () => {
	const encoded = await encodePhotoFile(await noisePhoto(2_400, 3_200));

	const analysis = await size(encoded.analysisDataUrl);
	const stored = await size(encoded.imageDataUrl);
	const thumbnail = await size(encoded.thumbnailDataUrl);
	expect(encoded.analysisDataUrl.length).toBeLessThanOrEqual(700 * 1024);
	expect(encoded.imageDataUrl.length).toBeLessThanOrEqual(250 * 1024);
	expect(encoded.thumbnailDataUrl.length).toBeLessThanOrEqual(24 * 1024);
	for (const { width, height } of [analysis, stored, thumbnail])
		expect(width / height).toBeCloseTo(0.75, 1);
	expect(analysis.height).toBeGreaterThan(stored.height);
	expect(stored.height).toBeGreaterThan(thumbnail.height);
});

it('uses the full target size for an ordinary photo and never enlarges a small one', async () => {
	const large = await encodePhotoFile(await plainPhoto(4_000, 3_000));
	expect(await size(large.analysisDataUrl)).toEqual({ width: 1_600, height: 1_200 });
	expect(await size(large.imageDataUrl)).toEqual({ width: 1_200, height: 900 });
	expect(await size(large.thumbnailDataUrl)).toEqual({ width: 256, height: 192 });

	const small = await encodePhotoFile(await plainPhoto(300, 100));
	expect(await size(small.analysisDataUrl)).toEqual({ width: 300, height: 100 });
});

it('rejects a file that is not an image', async () => {
	await expect(encodePhotoFile(new File(['text'], 'photo.jpg'))).rejects.toThrow();
});

function plainPhoto(width: number, height: number) {
	return photo(width, height, (context) => {
		context.fillStyle = 'seagreen';
		context.fillRect(0, 0, width, height);
	});
}

/** Noise is the worst case for JPEG compression, so it exercises the smaller fallbacks. */
function noisePhoto(width: number, height: number) {
	return photo(width, height, (context) => {
		const image = context.createImageData(width, height);
		let value = 1;
		for (let index = 0; index < image.data.length; index += 1) {
			value = (Math.imul(value, 1_103_515_245) + 12_345) >>> 0;
			image.data[index] = index % 4 === 3 ? 255 : value >>> 16;
		}
		context.putImageData(image, 0, 0);
	});
}

async function photo(
	width: number,
	height: number,
	draw: (context: CanvasRenderingContext2D) => void
) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	draw(canvas.getContext('2d') as CanvasRenderingContext2D);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
	return new File([blob as Blob], 'photo.png', { type: 'image/png' });
}

async function size(dataUrl: string) {
	const image = new Image();
	image.src = dataUrl;
	await image.decode();
	return { width: image.naturalWidth, height: image.naturalHeight };
}

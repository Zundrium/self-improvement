export type CameraFacingMode = 'environment' | 'user';

export function createCameraStartup() {
	let current = 0;

	return {
		begin: () => ++current,
		isCurrent: (attempt: number) => attempt === current,
		cancel: () => ++current
	};
}

export function cameraVideoConstraints(facingMode: CameraFacingMode): MediaTrackConstraints {
	return {
		facingMode: { ideal: facingMode },
		width: { ideal: 1920 },
		height: { ideal: 1440 },
		frameRate: { ideal: 30 }
	};
}

export function cameraErrorMessage(cause: unknown) {
	const name = cause instanceof Error ? cause.name : '';
	if (name === 'NotAllowedError')
		return 'Allow camera access in your phone settings, or choose photos from your gallery.';
	if (name === 'NotReadableError')
		return 'Another app may be using the camera. Try again, or choose photos from your gallery.';
	return 'The camera could not be opened. You can choose photos from your gallery instead.';
}

export async function decodeGalleryImage<T>(
	decodeBitmap: (() => Promise<T>) | undefined,
	decodeImageElement: () => Promise<T>
): Promise<T> {
	if (decodeBitmap) {
		try {
			return await decodeBitmap();
		} catch {
			return decodeImageElement();
		}
	}
	return decodeImageElement();
}

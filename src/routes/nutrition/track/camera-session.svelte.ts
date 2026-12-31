import {
	type CameraFacingMode,
	cameraErrorMessage,
	cameraVideoConstraints,
	createCameraStartup
} from './camera';
import { encodePhoto } from './photo-encoding';

/** Owns the camera stream of one open camera, from the first start until `stop`. */
export class CameraSession {
	status = $state<'opening' | 'ready' | 'error'>('opening');
	error = $state('');
	facingMode = $state<CameraFacingMode>('environment');
	private stream: MediaStream | null = null;
	private suspended = false;
	private readonly startup = createCameraStartup();

	constructor(private readonly video: () => HTMLVideoElement | null) {}

	async start() {
		this.stop();
		const attempt = this.startup.begin();
		this.status = 'opening';
		this.error = '';
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				video: cameraVideoConstraints(this.facingMode),
				audio: false
			});
			await this.show(stream, attempt);
		} catch (cause) {
			if (!this.startup.isCurrent(attempt)) return;
			this.stop();
			this.error = cameraErrorMessage(cause);
			this.status = 'error';
		}
	}

	switchCamera() {
		this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
		return this.start();
	}

	capture() {
		const video = this.video();
		if (!video?.videoWidth) throw new Error('Wait for the camera to focus, then try again.');
		return encodePhoto(video, video.videoWidth, video.videoHeight);
	}

	/** A pending permission question also hides the page, so only a running camera is suspended here. */
	suspend() {
		if (!this.stream) return;
		this.stop();
		this.status = 'opening';
		this.suspended = true;
	}

	resume() {
		if (this.suspended) void this.start();
	}

	stop() {
		this.startup.cancel();
		this.suspended = false;
		this.stream?.getTracks().forEach((track) => track.stop());
		this.stream = null;
		const video = this.video();
		if (video) video.srcObject = null;
	}

	private async show(stream: MediaStream, attempt: number) {
		const video = this.video();
		if (!video || !this.startup.isCurrent(attempt)) {
			stream.getTracks().forEach((track) => track.stop());
			return;
		}
		this.stream = stream;
		if (document.hidden) return this.suspend();
		video.srcObject = stream;
		await video.play();
		if (this.startup.isCurrent(attempt)) this.status = 'ready';
	}
}

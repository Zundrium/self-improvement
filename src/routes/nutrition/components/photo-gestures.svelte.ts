const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
/** A photo this close to its normal size snaps back to it. */
const MIN_ZOOMED_SCALE = 1.05;
const TAP_DISTANCE = 10;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 40;
const FLICK_MS = 250;

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Options = {
	/** The area in which a photo fits at its normal size. */
	frame: () => DOMRect | undefined;
	/** The natural size of the current photo, or nothing when it cannot be zoomed. */
	photo: () => Size | undefined;
	/** Asks for the next or the previous photo. */
	onturn: (step: 1 | -1) => void;
};

/** Turns pointers into zooming and moving the current photo, or into swiping to another one. */
export class PhotoGestures {
	scale = $state(1);
	x = $state(0);
	y = $state(0);
	/** How far a swipe has moved the row of photos. */
	swipe = $state(0);
	/** The photo follows the fingers directly and only animates once they are lifted. */
	touching = $state(false);
	private readonly pointers = new Map<number, Point>();
	private start = { centre: { x: 0, y: 0 }, spread: 0, scale: 1, x: 0, y: 0, time: 0 };
	private moved = false;
	private swiping = false;
	private lastTap: (Point & { time: number }) | null = null;

	constructor(private readonly options: Options) {}

	reset() {
		this.pointers.clear();
		this.touching = false;
		this.swipe = 0;
		this.lastTap = null;
		this.showWhole();
	}

	down(event: PointerEvent) {
		if (event.button !== 0 || this.pointers.size === 2) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		this.pointers.set(event.pointerId, this.position(event));
		this.touching = true;
		const single = this.pointers.size === 1;
		this.swiping = single && this.scale === 1;
		this.moved = !single;
		this.swipe = 0;
		this.begin(event.timeStamp);
	}

	move(event: PointerEvent) {
		if (!this.pointers.has(event.pointerId)) return;
		this.pointers.set(event.pointerId, this.position(event));
		const centre = this.centre();
		const horizontal = centre.x - this.start.centre.x;
		const vertical = centre.y - this.start.centre.y;
		if (!this.moved) {
			if (Math.hypot(horizontal, vertical) < TAP_DISTANCE) return;
			this.moved = true;
			this.swiping &&= Math.abs(horizontal) > Math.abs(vertical);
		}
		if (this.swiping) this.swipe = horizontal;
		else this.zoom(this.start.scale * (this.spread() / this.start.spread || 1), centre);
	}

	up(event: PointerEvent) {
		if (!this.pointers.has(event.pointerId)) return;
		const point = this.position(event);
		this.release(event);
		if (this.pointers.size) return;
		if (!this.moved) this.tap({ ...point, time: event.timeStamp });
		else if (this.swiping) this.finishSwipe(event.timeStamp);
	}

	cancel(event: PointerEvent) {
		if (!this.pointers.has(event.pointerId)) return;
		this.release(event);
		this.swipe = 0;
	}

	private release(event: PointerEvent) {
		this.pointers.delete(event.pointerId);
		this.touching = this.pointers.size > 0;
		if (this.touching) this.begin(event.timeStamp);
		else if (this.scale < MIN_ZOOMED_SCALE) this.showWhole();
	}

	private begin(time: number) {
		const { scale, x, y } = this;
		this.start = { centre: this.centre(), spread: this.spread(), scale, x, y, time };
	}

	private finishSwipe(time: number) {
		const { swipe } = this;
		const width = this.options.frame()?.width ?? 0;
		this.swipe = 0;
		const flicked = time - this.start.time < FLICK_MS && Math.abs(swipe) > TAP_DISTANCE * 2;
		if (flicked || Math.abs(swipe) > width / 4) this.options.onturn(swipe < 0 ? 1 : -1);
	}

	private tap(tap: Point & { time: number }) {
		const previous = this.lastTap;
		const double =
			previous &&
			tap.time - previous.time < DOUBLE_TAP_MS &&
			Math.hypot(tap.x - previous.x, tap.y - previous.y) < DOUBLE_TAP_DISTANCE;
		this.lastTap = double ? null : tap;
		if (!double) return;
		if (this.scale > 1) return this.showWhole();
		this.start = { ...this.start, centre: tap, scale: 1, x: 0, y: 0 };
		this.zoom(DOUBLE_TAP_SCALE, tap);
	}

	private showWhole() {
		this.scale = 1;
		this.x = 0;
		this.y = 0;
	}

	/** Keeps the part of the photo that was under the fingers under them. */
	private zoom(scale: number, centre: Point) {
		const frame = this.options.frame();
		const photo = this.options.photo();
		if (!frame || !photo) return;
		this.scale = Math.min(MAX_SCALE, Math.max(1, scale));
		const growth = this.scale / this.start.scale;
		const fit = Math.min(frame.width / photo.width, frame.height / photo.height) * this.scale;
		this.x = within(
			centre.x - (this.start.centre.x - this.start.x) * growth,
			(photo.width * fit - frame.width) / 2
		);
		this.y = within(
			centre.y - (this.start.centre.y - this.start.y) * growth,
			(photo.height * fit - frame.height) / 2
		);
	}

	/** Measured from the middle of the frame, where an untouched photo has its own middle. */
	private position(event: PointerEvent): Point {
		const frame = this.options.frame();
		return {
			x: event.clientX - (frame ? frame.x + frame.width / 2 : 0),
			y: event.clientY - (frame ? frame.y + frame.height / 2 : 0)
		};
	}

	private centre(): Point {
		const points = [...this.pointers.values()];
		return {
			x: points.reduce((total, { x }) => total + x, 0) / points.length,
			y: points.reduce((total, { y }) => total + y, 0) / points.length
		};
	}

	private spread() {
		const [first, second] = this.pointers.values();
		return second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
	}
}

function within(value: number, limit: number) {
	const reach = Math.max(0, limit);
	return Math.min(reach, Math.max(-reach, value));
}

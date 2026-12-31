import { MissingApiKeyError } from './ai/meal-analysis';
import { RequestLifetime, requestError, withAbort } from './workflow';

/** Runs one AI request at a time and remembers why the last one failed. */
export class EstimateRequest {
	running = $state(false);
	problem = $state.raw<{ message: string; needsKey?: boolean } | null>(null);
	private readonly lifetime = new RequestLifetime();

	async run<T>(send: (signal: AbortSignal) => Promise<T>) {
		this.problem = null;
		this.running = true;
		const request = this.lifetime.begin();
		try {
			const result = await withAbort(send(request.signal), request.signal);
			return this.lifetime.isCurrent(request.id) ? result : undefined;
		} catch (cause) {
			if (this.lifetime.isCurrent(request.id))
				this.problem = {
					message: requestError(cause, 'The estimate failed. Please try again.'),
					needsKey: cause instanceof MissingApiKeyError
				};
		} finally {
			request.finish();
			if (this.lifetime.isCurrent(request.id)) this.running = false;
		}
	}

	cancel() {
		this.lifetime.cancel();
		this.running = false;
	}

	/** The system may freeze a hidden page, so a request is stopped instead of left hanging. */
	suspend() {
		if (!this.running) return;
		this.cancel();
		this.problem = { message: 'This stopped because you left the app. Please try again.' };
	}
}

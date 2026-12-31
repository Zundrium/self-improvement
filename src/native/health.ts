import { Health, type AvailabilityResult } from '@capgo/capacitor-health';
import type { LocalDayRange } from '../domain/day-ranges';
import type { PermissionCheck } from '../domain/model';
import { healthProviderFailure } from '../domain/native-failures';
import type { StepRecord } from '../domain/steps';
import { requireNativeAndroid } from './platform';

const HEALTH_TYPE = 'steps' as const;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1_000;
const AVAILABILITY_REASONS = new Set([
	'Health Connect needs an update.',
	'Health Connect is unavailable on this device.',
	'Health Connect availability unknown.'
]);

export class AndroidHealthAdapter {
	async isAvailable(): Promise<AvailabilityResult> {
		requireNativeAndroid();
		try {
			const availability = await Health.isAvailable();
			return availability.available ? availability : unavailableHealth(availability.reason);
		} catch {
			return unavailableHealth('Health Connect availability could not be checked.');
		}
	}

	async checkPermission(): Promise<PermissionCheck> {
		requireNativeAndroid();
		try {
			const availability = await Health.isAvailable();
			if (!availability.available) {
				return { state: 'unavailable', message: availabilityReason(availability.reason) };
			}
			const status = await Health.checkAuthorization({ read: [HEALTH_TYPE], write: [] });
			return { state: status.readAuthorized.includes(HEALTH_TYPE) ? 'granted' : 'denied' };
		} catch (cause) {
			throw healthProviderFailure(cause);
		}
	}

	async requestReadPermissions() {
		requireNativeAndroid();
		try {
			return await Health.requestAuthorization({ read: [HEALTH_TYPE], write: [] });
		} catch (cause) {
			throw healthProviderFailure(cause);
		}
	}

	async readStepRecords(firstDay: LocalDayRange, now: Date): Promise<StepRecord[]> {
		requireNativeAndroid();
		try {
			const { samples } = await Health.readSamples({
				dataType: HEALTH_TYPE,
				// A record that began on the previous day can continue into the first day.
				startDate: new Date(firstDay.startMilliseconds - DAY_MILLISECONDS).toISOString(),
				endDate: now.toISOString(),
				// The plugin stops at 100 records unless the limit is 0.
				limit: 0
			});
			return samples;
		} catch (cause) {
			throw healthProviderFailure(cause);
		}
	}

	async openSettings() {
		requireNativeAndroid();
		await Health.openHealthConnectSettings();
	}

	async showPrivacyPolicy() {
		requireNativeAndroid();
		await Health.showPrivacyPolicy();
	}
}

function unavailableHealth(reason?: string): AvailabilityResult {
	return { available: false, platform: 'android', reason: availabilityReason(reason) };
}

function availabilityReason(reason?: string) {
	return reason && AVAILABILITY_REASONS.has(reason)
		? reason
		: 'Health Connect availability could not be checked.';
}

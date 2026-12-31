import { Health, type AvailabilityResult } from '@capgo/capacitor-health';
import type { LocalDayRange } from '../domain/day-ranges';
import type { PermissionCheck } from '../domain/model';
import { healthProviderFailure } from '../domain/native-failures';
import { STEP_HISTORY_DAYS, type StepRecord } from '../domain/steps';
import { requireNativeAndroid } from './platform';

const HEALTH_TYPE = 'steps' as const;
// Health Connect shares 30 days without history access; one is spent on the lookback below.
const DEFAULT_HISTORY_DAYS = 29;
const MAX_RECORDS = 1_000_000;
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
			return await Health.requestAuthorization({
				read: [HEALTH_TYPE],
				write: [],
				requestHistoryAccess: true
			});
		} catch (cause) {
			throw healthProviderFailure(cause);
		}
	}

	async availableHistoryDays() {
		requireNativeAndroid();
		try {
			const status = await Health.checkAuthorization({
				read: [HEALTH_TYPE],
				write: [],
				requestHistoryAccess: true
			});
			return status.historyAccessAuthorized ? STEP_HISTORY_DAYS : DEFAULT_HISTORY_DAYS;
		} catch (cause) {
			throw healthProviderFailure(cause);
		}
	}

	async readStepRecords(days: LocalDayRange[], now: Date): Promise<StepRecord[]> {
		requireNativeAndroid();
		try {
			const { samples } = await Health.readSamples({
				dataType: HEALTH_TYPE,
				// A record that began on the previous day can continue into the first day.
				startDate: new Date(days[0].startMilliseconds - DAY_MILLISECONDS).toISOString(),
				endDate: new Date(
					Math.min(days[days.length - 1].endMilliseconds, now.getTime())
				).toISOString(),
				// An explicit limit gives pages of 500 instead of 100, which avoids the read quota.
				limit: MAX_RECORDS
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

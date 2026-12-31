import { redirect } from '@sveltejs/kit';
import { ApiError, localOperation } from '$lib/api';
import type { PageLoad } from './$types';
import { APP_RESOURCES, registerResources } from '$lib/app/resources';

export const load: PageLoad = async ({ params, depends }) => {
	registerResources(depends, APP_RESOURCES.local, APP_RESOURCES.tracker('nutrition'));
	try {
		return await localOperation('nutritionEntry', { entryId: params.entryId });
	} catch (cause) {
		// Going back after deleting a meal leads to an entry that no longer exists.
		if (cause instanceof ApiError && cause.status === 404) redirect(307, '/nutrition/log/today');
		throw cause;
	}
};

// twin-of: swr.ts@f2bc1073f818
import { type Accessor, createEffect, createSignal } from "solid-js";
import type { PatronsListLoaderData } from "~/features/front-page/routes/patrons-list";
import { getWeaponUsage } from "~/features/sendouq/q-urls";
import type { FriendsForAddingLoaderData } from "~/features/sendouq/routes/friends-for-adding";
import type { WeaponUsageLoaderData } from "~/features/sendouq/routes/weapon-usage";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { logger } from "~/utils/logger";
import { GET_FRIENDS_FOR_ADDING_ROUTE, PATRONS_LIST_ROUTE } from "~/utils/urls";
import { useHydrated } from "./useHydrated";

// responses never change within a page load (like `swr/immutable`), so each url is fetched once and shared
const responseCache = new Map<string, unknown>();
const requestsInFlight = new Map<string, Promise<unknown>>();

/** Fields are accessors. */
export function useWeaponUsage(
	args: Accessor<{
		userId: number;
		season: number;
		modeShort: ModeShort;
		stageId: StageId;
	}>,
) {
	const { data, error } = useImmutableJson<WeaponUsageLoaderData>(
		() => getWeaponUsage(args()),
		"getWeaponUsage",
	);

	return {
		weaponUsage: () => data()?.usage,
		isLoading: () => !error() && !data(),
		isError: error,
	};
}

/** Fields are accessors. */
export function useFriendsForAdding() {
	const { data, error } = useImmutableJson<FriendsForAddingLoaderData>(
		() => GET_FRIENDS_FOR_ADDING_ROUTE,
		GET_FRIENDS_FOR_ADDING_ROUTE,
	);

	return {
		friends: () => data()?.friendsForAdding.friends,
		teams: () => data()?.friendsForAdding.teams,
		isLoading: () => !error() && !data(),
		isError: error,
	};
}

/** Fields are accessors. */
export function usePatrons() {
	const { data, error } = useImmutableJson<PatronsListLoaderData>(
		() => PATRONS_LIST_ROUTE,
		PATRONS_LIST_ROUTE,
	);

	return {
		patrons: () => data()?.patrons,
		isLoading: () => !error() && !data(),
		isError: error,
	};
}

/** JSON of `url()` fetched in the browser only, so the server and hydration render the loading state. */
function useImmutableJson<T>(url: Accessor<string>, key: string) {
	const hydrated = useHydrated();
	const [responsesVersion, setResponsesVersion] = createSignal(0);
	const [error, setError] = createSignal<unknown>(undefined);

	createEffect(url, (currentUrl) => {
		setError(undefined);
		if (responseCache.has(currentUrl)) return;

		let current = true;
		fetchJson(currentUrl, key).then(
			() => {
				if (current) setResponsesVersion((version) => version + 1);
			},
			(fetchError) => {
				if (current) setError(() => fetchError);
			},
		);
		return () => {
			current = false;
		};
	});

	const data = () => {
		responsesVersion();
		return hydrated() ? (responseCache.get(url()) as T | undefined) : undefined;
	};

	return { data, error };
}

function fetchJson(url: string, key: string) {
	const existing = requestsInFlight.get(url);
	if (existing) return existing;

	const request = fetch(url)
		.then(async (res) => {
			if (res.status !== 200) {
				logger.error(`swr error ${key}: status code ${res.status}`);
				throw new Error("fetching failed");
			}
			const json = await res.json();
			responseCache.set(url, json);
			return json;
		})
		.finally(() => requestsInFlight.delete(url));
	requestsInFlight.set(url, request);

	return request;
}

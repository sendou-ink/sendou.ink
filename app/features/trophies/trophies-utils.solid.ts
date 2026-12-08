// twin-of: trophies-utils.ts@593d18257433
import { isServer } from "@solidjs/web";
import { addWeeks } from "date-fns";
import type { RawPicoCAD2File } from "picocad2-web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	isHydrating,
} from "solid-js";
import { ADMIN_ID, QA_IDS } from "~/features/admin/admin-constants";
import type { Role } from "~/modules/permissions/types";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { compressToBase64, decompressFromBase64 } from "~/utils/compression";
import { databaseTimestampToDate } from "~/utils/dates";
import * as XpTrophy from "./core/XpTrophy";
import { TROPHY_UPCOMING_HIGHLIGHT_WEEKS } from "./trophies-constants";
import { trophyTermsAgreedPersisted } from "./trophies-persisted";

const DECOMPRESSED_MODEL_CACHE_MAX_CHARS = 16 * 1024 * 1024;

let xpTrophyMaster: RawPicoCAD2File | null = null;
let xpTrophyMasterLoading: Promise<void> | null = null;
const xpTrophyMasterListeners = new Set<() => void>();
const xpTrophyStates = new Map<string, string>();

// Downloads and parses the master file containing ALL XP trophies to create a model file for the requested variant.
// We get an overall smaller file size and better performance with this.
export function useXpTrophyState(
	variant: Accessor<XpTrophy.Variant | null>,
): Accessor<string | null> {
	const [master, setMaster] = createSignal<RawPicoCAD2File | null>(
		isServer || isHydrating() ? null : xpTrophyMaster,
	);

	createEffect(
		() => Boolean(variant()),
		(hasVariant) => {
			if (!hasVariant) return;

			const sync = () => setMaster(() => xpTrophyMaster);
			sync();

			return subscribeToXpTrophyMaster(sync);
		},
	);

	return () => {
		const currentVariant = variant();
		const currentMaster = master();
		if (!currentVariant || !currentMaster) return null;

		const code = XpTrophy.code(currentVariant);
		const cached = xpTrophyStates.get(code);
		if (cached) return cached;

		const state = JSON.stringify(
			XpTrophy.variantState(currentMaster, currentVariant),
		);
		xpTrophyStates.set(code, state);
		return state;
	};
}

function subscribeToXpTrophyMaster(listener: () => void) {
	xpTrophyMasterListeners.add(listener);

	if (!xpTrophyMasterLoading) {
		xpTrophyMasterLoading = import("./data/xp-trophies-master.txt?raw")
			.then(({ default: raw }) => {
				xpTrophyMaster = JSON.parse(raw);
				for (const notify of xpTrophyMasterListeners) notify();
			})
			.catch(() => {
				xpTrophyMasterLoading = null;
			});
	}

	return () => {
		xpTrophyMasterListeners.delete(listener);
	};
}

export function canBackfillTrophies(user?: { roles: Array<Role> } | null) {
	if (!user) return false;

	return user.roles.includes("ADMIN") || user.roles.includes("DEV");
}

/** Notified of new trophy submissions: only part of who may review ({@link canReviewTrophies}), STAFF outside this list can review but are not notified. */
export const TROPHY_SUBMISSION_NOTIFIED_IDS = [ADMIN_ID, ...QA_IDS];

export function canReviewTrophies(user?: { roles: Array<Role> } | null) {
	if (!user) return false;

	return user.roles.includes("STAFF") || user.roles.includes("QA");
}

export function hasUpcomingTournamentSoon(
	upcomingTournamentAt: number | null | undefined,
) {
	if (!upcomingTournamentAt) return false;

	const startTime = databaseTimestampToDate(upcomingTournamentAt);
	const now = new Date();

	return (
		startTime > now &&
		startTime <= addWeeks(now, TROPHY_UPCOMING_HIGHLIGHT_WEEKS)
	);
}

export function compressTrophyModel(model: string) {
	return compressToBase64(model);
}

const decompressedModelCache = new Map<string, string | null>();
let decompressedModelCacheChars = 0;

export function decompressTrophyModel(modelBase64: string) {
	const cached = decompressedModelCache.get(modelBase64);
	if (cached !== undefined) {
		decompressedModelCache.delete(modelBase64);
		decompressedModelCache.set(modelBase64, cached);
		return cached;
	}

	const decompressed = decompressFromBase64(modelBase64);
	decompressedModelCache.set(modelBase64, decompressed);
	decompressedModelCacheChars += cacheEntryChars(modelBase64, decompressed);

	for (const [oldestKey, oldestValue] of decompressedModelCache) {
		if (
			decompressedModelCacheChars <= DECOMPRESSED_MODEL_CACHE_MAX_CHARS ||
			decompressedModelCache.size === 1
		) {
			break;
		}

		decompressedModelCache.delete(oldestKey);
		decompressedModelCacheChars -= cacheEntryChars(oldestKey, oldestValue);
	}

	return decompressed;
}

/** `hasAgreedToTerms` is an accessor. */
export function useTrophyTermsAgreement() {
	const [hasAgreedToTerms, setHasAgreedToTerms] = usePersistedState(
		trophyTermsAgreedPersisted,
	);

	return { hasAgreedToTerms, agreeToTerms: () => setHasAgreedToTerms(true) };
}

function cacheEntryChars(key: string, value: string | null) {
	return key.length + (value?.length ?? 0);
}

/** How many items to render, growing by one per animation frame up to `total`; starts over from one when `resetKey` changes. */
export function useProgressiveRender(
	total: Accessor<number>,
	resetKey: Accessor<string>,
): Accessor<number> {
	const [count, setCount] = createSignal(() => {
		resetKey();
		return 1;
	});

	const isGrowing = createMemo(() => count() < total());

	// grows frame by frame until `isGrowing` flips, which cancels the loop
	createEffect(isGrowing, (growing) => {
		if (!growing) return;

		let id = requestAnimationFrame(function grow() {
			setCount((c) => c + 1);
			id = requestAnimationFrame(grow);
		});

		return () => cancelAnimationFrame(id);
	});

	return count;
}

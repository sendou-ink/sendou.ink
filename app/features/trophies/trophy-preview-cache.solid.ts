// twin-of: trophy-preview-cache.ts@81a969520555
/**
 * Keeps the first frame a trophy was drawn with as a PNG, so the next time the same trophy shows up
 * it can be a plain image instead of a WebGL viewer, which is slow to build (especially on Firefox).
 * Images are kept in memory for the session and in the Cache API across visits.
 */

import { isServer } from "@solidjs/web";
import type { ColorScheme } from "picocad2-web";
import {
	type Accessor,
	createMemo,
	createSignal,
	isHydrating,
	onSettled,
} from "solid-js";
import xpTrophiesMasterUrl from "./data/xp-trophies-master.txt?url";

/** Bump when trophies start rendering differently (a picocad2-web update, the viewer settings in `Trophy.tsx`) */
const CACHE_VERSION = 1;
const CACHE_NAME_PREFIX = "trophy-previews-v";
const CACHE_NAME = `${CACHE_NAME_PREFIX}${CACHE_VERSION}`;
const MAX_PERSISTED_IMAGES = 500;

const imageUrls = new Map<string, string>();
const persistedMisses = new Set<string>();
const lookupsInFlight = new Set<string>();
const listeners = new Set<() => void>();

let openedCache: Promise<Cache | null> | undefined;

/**
 * The key a trophy's image is cached under: what it looks like (its model, or its code for XP
 * trophies whose model is built from the bundled master file) and the color scheme it is drawn in.
 */
export function trophyPreviewKey({
	model,
	code,
	colorScheme,
}: {
	model: string;
	code?: string | null;
	colorScheme: ColorScheme;
}) {
	const appearance = code ? `${code}:${xpTrophiesMasterUrl}` : model;

	return `${resolveColorScheme(colorScheme)}:${appearance}`;
}

/**
 * The cached image of a trophy as an object URL: `null` when there is none, `undefined` while the
 * images of earlier visits are still being checked (always on the server and while hydrating).
 * `key` is an accessor, and so is the returned image.
 */
export function useTrophyPreviewImage(
	key: Accessor<string | null>,
): Accessor<string | null | undefined> {
	const [isLive, setIsLive] = createSignal(!isServer && !isHydrating());
	const [version, setVersion] = createSignal(0);

	onSettled(() => {
		setIsLive(true);
		return subscribe(() => setVersion((current) => current + 1));
	});

	return createMemo(() => {
		const currentKey = key();
		if (!currentKey) return null;
		if (!isLive()) return undefined;

		version();
		return imageUrlOf(currentKey);
	});
}

/**
 * Saves the frame currently on `canvas` as the image of `key`, unless one already exists.
 * Trophies showing the same key switch over once the image is decoded and ready to paint.
 */
export function storeTrophyPreview(
	key: string | null,
	canvas: HTMLCanvasElement,
) {
	if (!key || imageUrls.has(key)) return;

	canvas.toBlob((blob) => {
		if (!blob) return;

		void addImage(key, blob).then((added) => {
			if (added) void writePersisted(key, blob);
		});
	}, "image/png");
}

/**
 * Forgets every cached image, the persisted ones too unless `keepPersisted` (a new page load).
 * @internal
 */
export async function clearTrophyPreviews({
	keepPersisted = false,
}: {
	keepPersisted?: boolean;
} = {}) {
	for (const url of imageUrls.values()) URL.revokeObjectURL(url);
	imageUrls.clear();
	persistedMisses.clear();
	lookupsInFlight.clear();

	if (!keepPersisted && canPersist()) {
		openedCache = undefined;
		await caches.delete(CACHE_NAME);
	}
}

function resolveColorScheme(colorScheme: ColorScheme) {
	if (colorScheme !== "auto") return colorScheme;
	if (typeof window === "undefined" || !window.matchMedia) return "light";

	return window.matchMedia("(prefers-color-scheme: dark)").matches
		? "dark"
		: "light";
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function notify() {
	for (const listener of listeners) listener();
}

function imageUrlOf(key: string) {
	const url = imageUrls.get(key);
	if (url) return url;
	if (persistedMisses.has(key) || !canPersist()) return null;

	lookUpPersisted(key);
	return undefined;
}

function lookUpPersisted(key: string) {
	if (lookupsInFlight.has(key)) return;
	lookupsInFlight.add(key);

	void readPersisted(key).then(async (blob) => {
		if (!lookupsInFlight.has(key)) return;

		const added = blob ? await addImage(key, blob) : false;
		lookupsInFlight.delete(key);

		if (!added && !imageUrls.has(key)) {
			persistedMisses.add(key);
			notify();
		}
	});
}

async function addImage(key: string, blob: Blob) {
	const url = URL.createObjectURL(blob);

	try {
		// decoded up front, so an <img> replacing a drawn canvas paints in its first frame
		const image = new Image();
		image.src = url;
		await image.decode();
	} catch {
		URL.revokeObjectURL(url);
		return false;
	}

	if (imageUrls.has(key)) {
		URL.revokeObjectURL(url);
		return false;
	}

	imageUrls.set(key, url);
	notify();
	return true;
}

function canPersist() {
	return (
		typeof caches !== "undefined" &&
		typeof crypto !== "undefined" &&
		crypto.subtle !== undefined
	);
}

function openCache() {
	openedCache ??= caches
		.open(CACHE_NAME)
		.then((cache) => {
			void pruneOldImages(cache);
			return cache;
		})
		.catch(() => null);

	return openedCache;
}

async function pruneOldImages(cache: Cache) {
	try {
		for (const name of await caches.keys()) {
			if (name.startsWith(CACHE_NAME_PREFIX) && name !== CACHE_NAME) {
				await caches.delete(name);
			}
		}

		// keys come oldest first
		const requests = await cache.keys();
		const overflow = Math.max(0, requests.length - MAX_PERSISTED_IMAGES);
		for (const request of requests.slice(0, overflow)) {
			await cache.delete(request);
		}
	} catch {}
}

async function readPersisted(key: string) {
	try {
		const cache = await openCache();
		const response = await cache?.match(await persistedUrl(key));

		return response ? await response.blob() : null;
	} catch {
		return null;
	}
}

async function writePersisted(key: string, blob: Blob) {
	if (!canPersist()) return;

	try {
		const cache = await openCache();
		await cache?.put(
			await persistedUrl(key),
			new Response(blob, { headers: { "Content-Type": blob.type } }),
		);
	} catch {
		// out of quota or storage blocked, the image stays in memory
	}
}

async function persistedUrl(key: string) {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(key),
	);
	const hash = Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");

	return `/trophy-previews/${hash}`;
}

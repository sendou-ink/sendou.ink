import { Portal } from "@solidjs/web";
import {
	type GeoJSONSource,
	LngLatBounds,
	Map as MapLibreMap,
	Marker,
	NavigationControl,
	Popup,
	setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { createEffect, createSignal, onSettled, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Flag } from "~/components/Flag";
import { VenueLocaleTime } from "~/components/VenueLocaleTime";
import { useTheme } from "~/features/theme/core/provider";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { smallImageUrl } from "~/utils/urls";
import { whenAttached } from "~/utils/when-attached";
import type { LanMapData } from "../api/calendar-queries";
import styles from "./LanMap.module.css";

import "../lan-map-global.css";

const STYLE_URLS = {
	light: "https://tiles.openfreemap.org/styles/positron",
	dark: "https://tiles.openfreemap.org/styles/dark",
};
const SOURCE_ID = "lans";
/** Invisible, a source is only tiled (and its clusters queryable) while a layer uses it. */
const LAYER_ID = "lans-hidden";
const CLUSTER_RADIUS_PX = 48;
const FIT_PADDING_PX = 64;
const FIT_MAX_ZOOM = 6;
const POPUP_OFFSET_PX = 24;
const CARD_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	weekday: "short",
	day: "numeric",
	month: "short",
	hour: "numeric",
	minute: "numeric",
};

setWorkerUrl(workerUrl);

type Lan = LanMapData["lans"][number];

/** Upcoming LANs on a world map: clustered markers and a card per LAN. */
export function LanMap(props: { lans: Lan[] }) {
	const { t } = useTranslation(["calendar"]);
	const { htmlThemeClass } = useTheme();
	let container!: HTMLDivElement;
	let mapInstance: MapLibreMap | null = null;
	let popupInstance: Popup | null = null;
	const popupContent = document.createElement("div");
	const [selected, setSelected] = createSignal<Lan | null>(null);
	const [isMapUnsupported, setIsMapUnsupported] = createSignal(false);

	const styleUrl = () =>
		htmlThemeClass() === "light" ? STYLE_URLS.light : STYLE_URLS.dark;
	let appliedStyleUrl: string | null = null;

	const openCard = (lan: Lan) => {
		const map = mapInstance;
		const popup = popupInstance;
		if (!map || !popup) return;

		popup
			.setLngLat([lan.venue.longitude, lan.venue.latitude])
			.setDOMContent(popupContent)
			.addTo(map);
		// after, as moving an open popup closes it first
		setSelected(() => lan);
	};

	/** Undefined when the browser can't draw the map, else what removes it. */
	const createMap = () => {
		const lans = props.lans;
		appliedStyleUrl = styleUrl();

		let map: MapLibreMap;
		try {
			map = new MapLibreMap({
				container,
				style: appliedStyleUrl,
				center: [0, 30],
				zoom: 1,
				attributionControl: { compact: true },
			});
		} catch {
			// e.g. WebGL turned off
			setIsMapUnsupported(true);
			return;
		}
		map.addControl(new NavigationControl({ showCompass: false }));
		mapInstance = map;

		const popup = new Popup({
			closeButton: false,
			closeOnClick: false,
			offset: POPUP_OFFSET_PX,
			maxWidth: "none",
			className: styles.popup,
		});
		popup.on("close", () => setSelected(null));
		popupInstance = popup;

		const lansById = new Map(lans.map((lan) => [lan.id, lan]));

		if (lans.length > 0) {
			const bounds = new LngLatBounds();
			for (const lan of lans) {
				bounds.extend([lan.venue.longitude, lan.venue.latitude]);
			}
			map.fitBounds(bounds, {
				padding: FIT_PADDING_PX,
				maxZoom: FIT_MAX_ZOOM,
				duration: 0,
			});
		}

		// a theme switch reloads the style, dropping the source and layer
		map.on("style.load", () => {
			map.addSource(SOURCE_ID, {
				type: "geojson",
				data: lansGeoJson(lans),
				cluster: true,
				clusterRadius: CLUSTER_RADIUS_PX,
			});
			map.addLayer({
				id: LAYER_ID,
				type: "circle",
				source: SOURCE_ID,
				paint: { "circle-radius": 0, "circle-opacity": 0 },
			});
		});

		const markers = new Map<string, Marker>();
		let markersOnScreen = new Map<string, Marker>();

		const createLanMarker = (lan: Lan) => {
			const element = document.createElement("button");
			element.type = "button";
			element.className = styles.marker;
			element.setAttribute("aria-label", lan.name);
			const img = document.createElement("img");
			img.src = smallImageUrl(lan.logoUrl);
			img.alt = "";
			img.className = styles.markerImg;
			element.append(img);
			element.addEventListener("click", () => openCard(lan));

			return new Marker({ element }).setLngLat([
				lan.venue.longitude,
				lan.venue.latitude,
			]);
		};

		const createClusterMarker = (
			clusterId: number,
			count: number,
			coordinates: [number, number],
		) => {
			const element = document.createElement("button");
			element.type = "button";
			element.className = styles.cluster;
			element.textContent = String(count);
			element.setAttribute(
				"aria-label",
				t("calendar:lanMap.cluster", { count }),
			);
			element.addEventListener("click", async () => {
				const source = map.getSource<GeoJSONSource>(SOURCE_ID);
				if (!source) return;

				const zoom = await source.getClusterExpansionZoom(clusterId);
				map.easeTo({ center: coordinates, zoom });
			});

			return new Marker({ element }).setLngLat(coordinates);
		};

		const updateMarkers = () => {
			if (!map.getSource(SOURCE_ID) || !map.isSourceLoaded(SOURCE_ID)) return;

			const nextMarkers = new Map<string, Marker>();
			for (const feature of map.querySourceFeatures(SOURCE_ID)) {
				if (feature.geometry.type !== "Point") continue;
				const coordinates = feature.geometry.coordinates as [number, number];
				const properties = feature.properties;

				const key = properties.cluster
					? `cluster-${properties.cluster_id}`
					: `lan-${properties.id}`;
				if (nextMarkers.has(key)) continue;

				let marker = markers.get(key);
				if (!marker) {
					const lan = lansById.get(properties.id);
					if (properties.cluster) {
						marker = createClusterMarker(
							properties.cluster_id,
							properties.point_count,
							coordinates,
						);
					} else if (lan) {
						marker = createLanMarker(lan);
					} else {
						continue;
					}
					markers.set(key, marker);
				}

				nextMarkers.set(key, marker);
				if (!markersOnScreen.has(key)) marker.addTo(map);
			}

			for (const [key, marker] of markersOnScreen) {
				if (!nextMarkers.has(key)) marker.remove();
			}
			markersOnScreen = nextMarkers;
		};

		map.on("render", updateMarkers);
		map.on("click", (event) => {
			const target = event.originalEvent.target;
			if (target instanceof Element && target.closest(`.${styles.marker}`)) {
				return;
			}

			popup.remove();
		});

		return () => {
			popup.remove();
			map.remove();
			mapInstance = null;
			popupInstance = null;
		};
	};

	onSettled(() => {
		let removeMap: (() => void) | undefined;
		const cancelWait = whenAttached(
			() => container,
			() => {
				removeMap = createMap();
			},
		);

		return () => {
			cancelWait();
			removeMap?.();
		};
	});

	createEffect(styleUrl, (url) => {
		const map = mapInstance;
		if (!map || appliedStyleUrl === url) return;

		appliedStyleUrl = url;
		map.setStyle(url, { diff: false });
	});

	return (
		<div class="stack sm">
			{isMapUnsupported() ? (
				<Alert variation="ERROR" tiny>
					{t("calendar:lanMap.unsupported")}
				</Alert>
			) : null}
			<div ref={container} class={styles.map} data-testid="lan-map" />
			<Show when={selected()}>
				{(lan) => (
					<Portal mount={popupContent}>
						<LanCard lan={lan()} />
					</Portal>
				)}
			</Show>
		</div>
	);
}

function LanCard(props: { lan: Lan }) {
	return (
		<div class={styles.card} data-testid="lan-card">
			<img
				src={smallImageUrl(props.lan.logoUrl)}
				width={40}
				height={40}
				class={styles.cardImg}
				alt=""
			/>
			<div class={styles.cardBody}>
				<a href={props.lan.url} class={styles.cardName}>
					{props.lan.name}
				</a>
				<VenueLocaleTime
					date={props.lan.startsAt}
					options={CARD_DATE_OPTIONS}
					venueTimezone={props.lan.venue.timezone}
					class={styles.cardTime}
				/>
				<div class={styles.cardPlace}>
					<span>{props.lan.venue.city ?? props.lan.venue.name}</span>
					<Flag tiny countryCode={props.lan.venue.countryCode} />
				</div>
			</div>
		</div>
	);
}

function lansGeoJson(lans: Lan[]) {
	return {
		type: "FeatureCollection" as const,
		features: lans.map((lan) => ({
			type: "Feature" as const,
			geometry: {
				type: "Point" as const,
				coordinates: [lan.venue.longitude, lan.venue.latitude],
			},
			properties: { id: lan.id },
		})),
	};
}

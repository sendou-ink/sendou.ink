// twin-of: MapGallery.tsx@b88ddf85aa3c
import { createEffect, createMemo, createSignal, For } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import * as MapPicture from "../canvas/MapPicture";
import type { TeamIndex } from "../core/PlanDocument";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanMap from "../core/PlanMap";
import * as PlanTabs from "../core/PlanTabs";
import { planLinkPath, plannerCutoutUrl } from "../plans-urls";
import styles from "./MapGallery.module.css";

const MODE_FILTERS = ["ALL", ...modesShort] as const;
type ModeFilter = (typeof MODE_FILTERS)[number];
const COUNT_TEAMS = [
	{ label: "Off", team: null },
	{ label: "Team A", team: 0 },
	{ label: "Team B", team: 1 },
] as const;

/** Every map the planner has, drawn by the planner's own canvas, to look over what a build wrote. */
export function MapGallery() {
	const { t } = useTranslation(["game-misc"]);
	const [modeFilter, setModeFilter] = createSignal<ModeFilter>("ALL");
	const [isInked, setIsInked] = createSignal(false);
	const [rainmakerCountTeam, setRainmakerCountTeam] =
		createSignal<TeamIndex | null>(0);
	const [areClamSpawnsShown, setAreClamSpawnsShown] = createSignal(false);
	const [pictures, setPictures] = createSignal<Record<string, string>>({});

	const cards = createMemo(() => cardsOf(modeFilter(), rainmakerCountTeam()));

	createEffect(
		() => ({
			cards: cards(),
			isInked: isInked(),
			areClamSpawnsShown: areClamSpawnsShown(),
		}),
		(drawn) => {
			let isCancelled = false;
			const urls: string[] = [];
			setPictures({});

			const drawAll = async () => {
				for (const { id, key, rainmakerCount } of drawn.cards) {
					const picture = await MapPicture.render(key, {
						isInked: drawn.isInked,
						rainmakerCount,
						areClamSpawnsShown: drawn.areClamSpawnsShown,
					}).catch(() => null);
					if (isCancelled) return;
					if (!picture) continue;

					const url = URL.createObjectURL(picture);
					urls.push(url);
					setPictures((current) => ({ ...current, [id]: url }));
				}
			};
			void drawAll();

			return () => {
				isCancelled = true;
				for (const url of urls) URL.revokeObjectURL(url);
			};
		},
	);

	return (
		<div class={styles.gallery}>
			<div class={styles.bar}>
				<SendouChipRadioGroup aria-label="Mode">
					{MODE_FILTERS.map((filter) => (
						<SendouChipRadio
							name="map-gallery-mode"
							value={filter}
							checked={filter === modeFilter()}
							onChange={() => setModeFilter(filter)}
						>
							{filter === "ALL" ? "All" : filter}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
				<label class={styles.option}>
					<input
						type="checkbox"
						checked={isInked()}
						onChange={(event) => setIsInked(event.currentTarget.checked)}
					/>
					Ink everything
				</label>
				<label class={styles.option}>
					<input
						type="checkbox"
						checked={areClamSpawnsShown()}
						onChange={(event) =>
							setAreClamSpawnsShown(event.currentTarget.checked)
						}
					/>
					Clam spawns
				</label>
				<label class={styles.option}>
					Rainmaker count
					<select
						onChange={(event) =>
							setRainmakerCountTeam(
								event.currentTarget.value === ""
									? null
									: (Number(event.currentTarget.value) as TeamIndex),
							)
						}
					>
						{COUNT_TEAMS.map(({ label, team }) => (
							<option
								value={team ?? ""}
								selected={team === rainmakerCountTeam()}
							>
								{label}
							</option>
						))}
					</select>
				</label>
				<span class={styles.progress}>
					{Object.keys(pictures()).length} / {cards().length} drawn
				</span>
			</div>
			<div class={styles.maps}>
				<For each={cards()} keyed={(card) => card.id}>
					{(card) => {
						const bounds = () => PlanMap.boundsOf(card().key);
						const plannerPath = () =>
							planLinkPath(
								PlanTabs.single({
									...PlanDocument.empty({
										stageId: card().stageId,
										mode: card().mode,
									}),
									...(card().variant ? { variant: card().variant } : {}),
								}),
							);
						const picture = () => pictures()[card().id];

						return (
							<figure class={styles.map}>
								<figcaption class={styles.caption}>
									<span class={styles.name}>
										{card().key} · {t(`game-misc:STAGE_${card().stageId}`)}{" "}
										{card().mode}
										{card().variant ? ` (${card().variant})` : ""}
										{card().rainmakerCount
											? card().rainmakerCount?.isCheckpointBroken
												? ", checkpoint broken"
												: ", checkpoint up"
											: ""}
									</span>
									{plannerPath() ? <a href={plannerPath()!}>Planner</a> : null}
									<a
										href={plannerCutoutUrl(card().key)}
										target="_blank"
										rel="noreferrer"
									>
										Image
									</a>
								</figcaption>
								{picture() ? (
									<a href={picture()} target="_blank" rel="noreferrer">
										<img
											class={styles.picture}
											src={picture()}
											alt={card().id}
											width={bounds().width}
											height={bounds().height}
										/>
									</a>
								) : (
									<div
										class={styles.picture}
										style={{
											"aspect-ratio": `${bounds().width} / ${bounds().height}`,
										}}
									/>
								)}
							</figure>
						);
					}}
				</For>
			</div>
		</div>
	);
}

/** A picture of the gallery. */
type Card = NonNullable<ReturnType<typeof PlanMap.parseKey>> & {
	/** Tells a map's pictures apart. */
	id: string;
	key: PlanMap.MapKey;
	rainmakerCount: MapPicture.MapPictureOverlays["rainmakerCount"];
};

/**
 * A picture each for the maps of the mode. With a Rainmaker count shown, a Rainmaker map has two:
 * the count before the team has broken a checkpoint and the one after.
 */
function cardsOf(
	modeFilter: ModeFilter,
	rainmakerCountTeam: TeamIndex | null,
): Card[] {
	return PlanMap.allKeys()
		.map((key) => ({ key, ...PlanMap.parseKey(key)! }))
		.filter(({ mode }) => modeFilter === "ALL" || mode === modeFilter)
		.flatMap((map): Card[] =>
			map.mode === "RM" && rainmakerCountTeam !== null
				? [false, true].map((isCheckpointBroken) => ({
						...map,
						id: isCheckpointBroken ? `${map.key} broken` : map.key,
						rainmakerCount: { team: rainmakerCountTeam, isCheckpointBroken },
					}))
				: [{ ...map, id: map.key, rainmakerCount: null }],
		);
}

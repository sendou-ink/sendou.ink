import * as React from "react";
import { useTranslation } from "react-i18next";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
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
	const [modeFilter, setModeFilter] = React.useState<ModeFilter>("ALL");
	const [isInked, setIsInked] = React.useState(false);
	const [rainmakerCountTeam, setRainmakerCountTeam] =
		React.useState<TeamIndex | null>(0);
	const [areClamSpawnsShown, setAreClamSpawnsShown] = React.useState(false);
	const [pictures, setPictures] = React.useState<Record<string, string>>({});

	const cards = cardsOf(modeFilter, rainmakerCountTeam);

	React.useEffect(() => {
		let isCancelled = false;
		const urls: string[] = [];
		setPictures({});

		const drawAll = async () => {
			for (const { id, key, rainmakerCount } of cardsOf(
				modeFilter,
				rainmakerCountTeam,
			)) {
				const picture = await MapPicture.render(key, {
					isInked,
					rainmakerCount,
					areClamSpawnsShown,
				}).catch(() => null);
				if (isCancelled) return;
				if (!picture) continue;

				const url = URL.createObjectURL(picture);
				urls.push(url);
				setPictures((drawn) => ({ ...drawn, [id]: url }));
			}
		};
		void drawAll();

		return () => {
			isCancelled = true;
			for (const url of urls) URL.revokeObjectURL(url);
		};
	}, [modeFilter, isInked, rainmakerCountTeam, areClamSpawnsShown]);

	return (
		<div className={styles.gallery}>
			<div className={styles.bar}>
				<SendouChipRadioGroup aria-label="Mode">
					{MODE_FILTERS.map((filter) => (
						<SendouChipRadio
							key={filter}
							name="map-gallery-mode"
							value={filter}
							checked={filter === modeFilter}
							onChange={() => setModeFilter(filter)}
						>
							{filter === "ALL" ? "All" : filter}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
				<label className={styles.option}>
					<input
						type="checkbox"
						checked={isInked}
						onChange={(event) => setIsInked(event.target.checked)}
					/>
					Ink everything
				</label>
				<label className={styles.option}>
					<input
						type="checkbox"
						checked={areClamSpawnsShown}
						onChange={(event) => setAreClamSpawnsShown(event.target.checked)}
					/>
					Clam spawns
				</label>
				<label className={styles.option}>
					Rainmaker count
					<select
						value={rainmakerCountTeam ?? ""}
						onChange={(event) =>
							setRainmakerCountTeam(
								event.target.value === ""
									? null
									: (Number(event.target.value) as TeamIndex),
							)
						}
					>
						{COUNT_TEAMS.map(({ label, team }) => (
							<option key={label} value={team ?? ""}>
								{label}
							</option>
						))}
					</select>
				</label>
				<span className={styles.progress}>
					{Object.keys(pictures).length} / {cards.length} drawn
				</span>
			</div>
			<div className={styles.maps}>
				{cards.map(({ id, key, stageId, mode, variant, rainmakerCount }) => {
					const bounds = PlanMap.boundsOf(key);
					const plannerPath = planLinkPath(
						PlanTabs.single({
							...PlanDocument.empty({ stageId, mode }),
							...(variant ? { variant } : {}),
						}),
					);

					return (
						<figure key={id} className={styles.map}>
							<figcaption className={styles.caption}>
								<span className={styles.name}>
									{key} · {t(`game-misc:STAGE_${stageId}`)} {mode}
									{variant ? ` (${variant})` : ""}
									{rainmakerCount
										? rainmakerCount.isCheckpointBroken
											? ", checkpoint broken"
											: ", checkpoint up"
										: ""}
								</span>
								{plannerPath ? <a href={plannerPath}>Planner</a> : null}
								<a
									href={plannerCutoutUrl(key)}
									target="_blank"
									rel="noreferrer"
								>
									Image
								</a>
							</figcaption>
							{pictures[id] ? (
								<a href={pictures[id]} target="_blank" rel="noreferrer">
									<img
										className={styles.picture}
										src={pictures[id]}
										alt={id}
										width={bounds.width}
										height={bounds.height}
									/>
								</a>
							) : (
								<div
									className={styles.picture}
									style={{ aspectRatio: `${bounds.width} / ${bounds.height}` }}
								/>
							)}
						</figure>
					);
				})}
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

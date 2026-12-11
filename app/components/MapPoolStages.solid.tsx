// twin-of: MapPoolStages.tsx@82cbfde92cca
import { For } from "solid-js";
import { Image } from "~/components/Image";
import type { MapPool } from "~/features/map-list-generator/core/map-pool";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { modeImageUrl, stageImageUrl } from "~/utils/urls";

import styles from "./MapPoolStages.module.css";

/** Read-only view of a map pool: a row per stage in it with the modes it is played in. */
export function MapPoolStages(props: { mapPool: MapPool }) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<div class="stack md">
			<For each={stageIds.filter((stageId) => props.mapPool.hasStage(stageId))}>
				{(stageId) => (
					<div class={styles.stageRow}>
						<Image
							class={styles.stageImage}
							alt=""
							path={stageImageUrl(stageId)}
							width={80}
							height={45}
						/>
						<div class={styles.stageNameRow}>
							<div>{t(`game-misc:STAGE_${stageId}`)}</div>
							<div class={styles.modes}>
								<For
									each={modesShort.filter((mode) =>
										props.mapPool.has({ stageId, mode }),
									)}
								>
									{(mode) => (
										<Image
											title={t(`game-misc:MODE_LONG_${mode}`)}
											alt={t(`game-misc:MODE_LONG_${mode}`)}
											path={modeImageUrl(mode)}
											width={33}
											height={33}
										/>
									)}
								</For>
							</div>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

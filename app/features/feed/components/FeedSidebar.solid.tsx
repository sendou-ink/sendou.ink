// twin-of: FeedSidebar.tsx@18c180620455
import { createMemo, For, Show } from "solid-js";
import { ModeImage, StageImage } from "~/components/Image";
import { RefreshCw, Tv } from "~/components/icons/lucide";
import { SideNavHeader } from "~/components/SideNav";
import { StreamListItems } from "~/components/StreamListItems";
import { useUser } from "~/features/auth/core/user";
import { useLayoutData } from "~/features/layout/LayoutDataProvider";
import type * as SplatoonRotationRepository from "~/features/splatoon-rotations/SplatoonRotationRepository.server";
import {
	SPLATOON_ROTATION_TYPES,
	type SplatoonRotationType,
} from "~/features/splatoon-rotations/splatoon-rotations-constants";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { SPLATOON_3_INK } from "~/utils/urls";
import styles from "./FeedSidebar.module.css";

type Rotation = Awaited<
	ReturnType<typeof SplatoonRotationRepository.findAll>
>[number];

const ROTATION_TYPE_LABELS = {
	SERIES: "front:rotations.series",
	OPEN: "front:rotations.open",
	X: "front:rotations.x",
} as const satisfies Record<SplatoonRotationType, string>;

export function FeedSidebar(props: {
	rotations: Rotation[];
	/** Database timestamp the rotations are shown relative to */
	now: number;
}) {
	const { t } = useTranslation(["front"]);
	const user = useUser();
	const layoutData = useLayoutData();
	const streams = () => layoutData.sidebar()?.streams ?? [];

	return (
		<aside class={styles.sidebar}>
			<RotationsPanel rotations={props.rotations} now={props.now} />
			<section class={styles.panel}>
				<SideNavHeader icon={<Tv />}>
					{t("front:sideNav.streams")}
				</SideNavHeader>
				<div class={styles.streams}>
					{streams().length === 0 ? (
						<div class={styles.empty}>{t("front:sideNav.noStreams")}</div>
					) : (
						<StreamListItems
							streams={streams()}
							isLoggedIn={Boolean(user())}
							savedTournamentIds={layoutData.sidebar()?.savedTournamentIds}
						/>
					)}
				</div>
			</section>
		</aside>
	);
}

function RotationsPanel(props: { rotations: Rotation[]; now: number }) {
	const { t } = useTranslation(["front", "game-misc"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	const rows = createMemo(() =>
		SPLATOON_ROTATION_TYPES.flatMap((type) => {
			const upcoming = props.rotations
				.filter(
					(rotation) => rotation.type === type && rotation.endsAt > props.now,
				)
				.sort((a, b) => a.startsAt - b.startsAt);
			const current = upcoming.find(
				(rotation) => rotation.startsAt <= props.now,
			);
			if (!current) return [];

			return [
				{
					type,
					current,
					next: upcoming.find(
						(rotation) => rotation.startsAt >= current.endsAt,
					),
				},
			];
		}),
	);

	const endsAt = () => rows()[0].current.endsAt;
	const progress = () => {
		const { startsAt } = rows()[0].current;
		return (props.now - startsAt) / (endsAt() - startsAt);
	};

	return (
		<Show when={rows().length > 0}>
			<section class={styles.panel}>
				<SideNavHeader
					icon={<RefreshCw />}
					action={
						<span class={styles.endsIn}>
							Ends {formatDistanceToNow(endsAt(), { addSuffix: true })}
						</span>
					}
				>
					Rotations
				</SideNavHeader>
				<div class={styles.progress}>
					<div
						class={styles.progressBar}
						style={{ width: `${Math.min(1, progress()) * 100}%` }}
					/>
				</div>
				<ul class={styles.rotations}>
					<For each={rows()} keyed={(row) => row.type}>
						{(row) => (
							<li class={styles.rotation}>
								<div class={styles.rotationHeader}>
									<ModeImage
										mode={row().current.mode as ModeShort}
										width={22}
									/>
									<span class={styles.rotationMode}>
										{t(
											`game-misc:MODE_LONG_${row().current.mode as ModeShort}`,
										)}
									</span>
									<span class={styles.rotationType}>
										{t(ROTATION_TYPE_LABELS[row().type])}
									</span>
								</div>
								<div class={styles.stages}>
									<For
										each={[row().current.stageId1, row().current.stageId2]}
										keyed={false}
									>
										{(stageId) => (
											<div class={styles.stage}>
												<StageImage
													stageId={stageId() as StageId}
													width={160}
													class={styles.stageImage}
													containerClassName={styles.stageImageContainer}
												/>
												<span class={styles.stageName}>
													{t(`game-misc:STAGE_${stageId() as StageId}`)}
												</span>
											</div>
										)}
									</For>
								</div>
								{row().next ? (
									<div class={styles.next}>
										<span class={styles.nextLabel}>
											{t("front:rotations.nextLabel")}
										</span>
										<ModeImage
											mode={row().next!.mode as ModeShort}
											width={14}
										/>
										<span class={styles.nextStages}>
											{shortStageName(
												t(`game-misc:STAGE_${row().next!.stageId1 as StageId}`),
											)}
											,{" "}
											{shortStageName(
												t(`game-misc:STAGE_${row().next!.stageId2 as StageId}`),
											)}
										</span>
									</div>
								) : null}
							</li>
						)}
					</For>
				</ul>
				<div class={styles.credit}>
					<a href={SPLATOON_3_INK} target="_blank" rel="noopener noreferrer">
						{t("front:rotations.credit")}
					</a>
				</div>
			</section>
		</Show>
	);
}

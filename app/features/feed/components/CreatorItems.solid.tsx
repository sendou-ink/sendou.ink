// twin-of: CreatorItems.tsx@aa406c9c67f6
import { createSignal, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { BuildCard } from "~/components/BuildCard";
import { ModeImage, StageImage, WeaponImage } from "~/components/Image";
import { Play } from "~/components/icons/lucide";
import { userArtPage } from "~/features/art/art-urls";
import { BigImageDialog } from "~/features/art/components/ArtGrid";
import {
	smallImageFileName,
	vodVideoPage,
	youtubeThumbnailUrl,
} from "~/utils/urls";
import type { FeedItem } from "../core/FeedItems.server";
import styles from "./CreatorItems.module.css";
import type { FeedItemContent } from "./FeedItemCard";
import { countText, UnknownWeaponImage, UserName } from "./FeedParts";
import partsStyles from "./FeedParts.module.css";

export function creatorItemContent(item: FeedItem): FeedItemContent | null {
	switch (item.type) {
		case "ART_NEW": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> posted{" "}
						<a href={userArtPage(data.actor)}>
							{data.count} new {data.count === 1 ? "piece" : "pieces"}
						</a>
					</>
				),
				body: (
					<>
						<ArtGallery pieces={data.pieces} />
						{data.description ? (
							<div class="text-sm">{data.description}</div>
						) : null}
					</>
				),
			};
		}
		case "ART_TAGGED": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> tagged{" "}
						<UserName user={data.tagged} /> in art
					</>
				),
				body: (
					<>
						<ArtGallery pieces={data.pieces} isSmall={false} />
						{data.description ? (
							<div class="text-sm">{data.description}</div>
						) : null}
					</>
				),
			};
		}
		case "ART_COMMISSIONS": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> opened commissions
					</>
				),
				body: (
					<>
						<ArtGallery pieces={data.pieces} />
						<div class={[partsStyles.quote, "text-xs"]}>{data.text}</div>
					</>
				),
			};
		}
		case "BUILD_NEW":
		case "BUILD_FOR_YOU": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line:
					item.type === "BUILD_FOR_YOU" ? (
						<>
							<UserName user={data.actor} /> ({data.peakXp} XP) posted a build
							for a weapon you play
						</>
					) : (
						<>
							<UserName user={data.actor} /> published a build:{" "}
							<b>{data.build.title}</b>
						</>
					),
				body: (
					<div class={styles.buildCard}>
						<BuildCard
							build={data.build}
							owner={{ ...data.actor, plusTier: null }}
							showOwner={false}
						/>
					</div>
				),
			};
		}
		case "VOD_NEW": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.submitter} size="xs" />,
				line: (
					<>
						New {data.type.toLowerCase()} VoD:{" "}
						<a href={vodVideoPage(data.videoId)} class="font-bold">
							{data.title}
						</a>
					</>
				),
				body: (
					<>
						<div class={partsStyles.thumb}>
							<img
								src={youtubeThumbnailUrl(data.youtubeId, "mqdefault")}
								alt=""
								loading="lazy"
							/>
							<span class={partsStyles.thumbPlay}>
								<Play size={22} fill="currentColor" />
							</span>
							<span class={[partsStyles.thumbTag, partsStyles.pill]}>
								{countText(data.matchCount, "game")}
							</span>
						</div>
						<div class={[partsStyles.row, partsStyles.between]}>
							<div class={partsStyles.row}>
								{data.players.map((player) => (
									<span class={partsStyles.rowNoWrap}>
										{player.user ? (
											<Avatar user={player.user} size="xxxsm" />
										) : null}
										<span class="text-xs">
											{player.user?.username ?? player.name}
										</span>
										<WeaponImage
											weaponSplId={player.weaponSplId}
											variant="build"
											size={22}
										/>
									</span>
								))}
							</div>
							<div class={partsStyles.rowNoWrap}>
								{data.modes.map((mode) => (
									<ModeImage mode={mode} size={18} />
								))}
							</div>
						</div>
					</>
				),
				href: vodVideoPage(data.videoId),
			};
		}
		case "XRANK_TOP_500": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> placed <b>#{data.rank}</b> in X Rank
					</>
				),
				body: (
					<div
						class={[
							partsStyles.hero,
							partsStyles.heroAccent,
							partsStyles.heroRow,
						]}
					>
						<WeaponImage
							weaponSplId={data.weaponSplId}
							variant="build"
							size={44}
						/>
						<div class={partsStyles.grow}>
							<div class={partsStyles.bigScore}>#{data.rank}</div>
							<div class="text-xs text-lighter">
								{data.region === "WEST" ? "Takoroka" : "Tentatek"} ·{" "}
								{data.month}/{data.year}
							</div>
						</div>
						<div>
							<div class="font-bold">{data.power.toFixed(1)}</div>
							<div class="text-xs text-lighter">X Power</div>
						</div>
						<ModeImage mode={data.mode} size={24} />
					</div>
				),
			};
		}
		case "SCANNER_SCORECARD": {
			const { data } = item;
			return {
				avatar: <Avatar user={data.actor} size="xs" />,
				line: (
					<>
						<UserName user={data.actor} /> scanned a match
					</>
				),
				body: (
					<>
						<div class={[partsStyles.row, partsStyles.between]}>
							<span class={styles.code}>{data.replayCode}</span>
							<span class={partsStyles.rowNoWrap}>
								{data.mode ? <ModeImage mode={data.mode} size={20} /> : null}
								{data.stageId !== null ? (
									<StageImage
										stageId={data.stageId}
										width={64}
										class={partsStyles.logo}
									/>
								) : null}
								<span
									class={[
										partsStyles.pill,
										data.isWin ? "text-success" : "text-error",
									]}
								>
									{data.isWin ? "WIN" : "LOSS"}
								</span>
							</span>
						</div>
						<div class={styles.tableWrap}>
							<table class={partsStyles.table}>
								<thead>
									<tr>
										<th />
										<th>Player</th>
										<th class={partsStyles.numeric}>K/A</th>
										<th class={partsStyles.numeric}>D</th>
										<th class={partsStyles.numeric}>Sp</th>
										<th class={partsStyles.numeric}>Paint</th>
									</tr>
								</thead>
								<tbody>
									{data.teams.flatMap((team) =>
										team.map((player) => (
											<tr class={player.isPov ? partsStyles.highlightRow : ""}>
												<td>
													{player.weaponId !== null ? (
														<WeaponImage
															weaponSplId={player.weaponId}
															variant="build"
															size={22}
														/>
													) : (
														<UnknownWeaponImage size={22} />
													)}
												</td>
												<td
													class={[partsStyles.ellipsis, partsStyles.fillCell]}
												>
													{player.name ?? "?"}
												</td>
												<td class={partsStyles.numeric}>{player.ka ?? "–"}</td>
												<td class={partsStyles.numeric}>{player.d ?? "–"}</td>
												<td class={partsStyles.numeric}>{player.s ?? "–"}</td>
												<td class={partsStyles.numeric}>
													{player.paint ?? "–"}
												</td>
											</tr>
										)),
									)}
								</tbody>
							</table>
						</div>
					</>
				),
			};
		}
		default:
			return null;
	}
}

function ArtGallery(props: {
	pieces: Array<{ url: string; description: string | null; createdAt: number }>;
	isSmall?: boolean;
}) {
	const [bigIndex, setBigIndex] = createSignal<number | null>(null);
	const bigPiece = () => {
		const index = bigIndex();
		return index !== null ? props.pieces[index] : null;
	};

	return (
		<div
			class={[
				styles.gallery,
				{ [styles.galleryOne]: props.pieces.length === 1 },
			]}
		>
			{props.pieces.map((piece, i) => (
				<button
					type="button"
					class={styles.galleryButton}
					onClick={() => setBigIndex(i)}
					aria-label="Open art"
				>
					<img
						src={
							(props.isSmall ?? true)
								? smallImageFileName(piece.url)
								: piece.url
						}
						alt=""
						loading="lazy"
					/>
				</button>
			))}
			<Show when={bigPiece()}>
				{(piece) => (
					<BigImageDialog
						art={piece()}
						close={() => setBigIndex(null)}
						navigation={{
							index: bigIndex() ?? 0,
							count: props.pieces.length,
							onChange: (index) => setBigIndex(index),
						}}
					/>
				)}
			</Show>
		</div>
	);
}

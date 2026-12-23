import { Avatar } from "~/components/Avatar";
import {
	Image,
	ModeImage,
	OutlinedImage,
	StageImage,
	WeaponImage,
} from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import { SiteLogoMark } from "~/components/SiteLogoMark";
import {
	type TournamentStatus,
	tournamentLandingPage,
} from "~/features/tournament/tournament-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { truncateWithOverflow } from "~/utils/arrays";
import type { CommonUser } from "~/utils/kysely.server";
import {
	abilityImageUrl,
	type NavIcon,
	navIconUrl,
	userPage,
} from "~/utils/urls";
import styles from "./FeedParts.module.css";

export function UserName(props: {
	user: Pick<CommonUser, "id" | "username" | "customUrl">;
}) {
	return (
		<a href={userPage(props.user)} class={styles.userName}>
			{props.user.username}
		</a>
	);
}

export function UserStack(props: {
	users: Array<Pick<CommonUser, "id" | "avatar">>;
	max?: number;
}) {
	const truncated = () => truncateWithOverflow(props.users, props.max ?? 5);

	return (
		<span class={styles.stack}>
			{truncated().shown.map((user) => (
				<Avatar user={user} size="xxs" class={styles.stackAvatar} />
			))}
			{truncated().hiddenCount > 0 ? (
				<span class={styles.stackMore}>+{truncated().hiddenCount}</span>
			) : null}
		</span>
	);
}

export function LogoAvatar(props: {
	url: string | null;
	name: string;
	size?: "xxs" | "xs" | "sm" | "xsm";
}) {
	return (
		<Avatar
			url={props.url}
			identiconInput={props.name}
			size={props.size ?? "xs"}
			class={styles.logo}
		/>
	);
}

/** Post avatar of sendou.ink itself */
export function SiteLogoAvatar() {
	return <SiteLogoMark class={styles.siteLogo} />;
}

/** Post avatar of a site feature, for posts not about any one user */
export function NavIconAvatar(props: { navIcon: NavIcon }) {
	return <Image path={navIconUrl(props.navIcon)} alt="" size={36} />;
}

export function WinLoss(props: { isWin: boolean }) {
	return (
		<span class={[styles.winLoss, props.isWin ? styles.win : styles.loss]}>
			{props.isWin ? "W" : "L"}
		</span>
	);
}

export function MapTiles(props: {
	maps: Array<{ mode: ModeShort; stageId: StageId; isWin?: boolean }>;
	max?: number;
}) {
	const max = () => props.max ?? 6;

	return (
		<>
			<div class={styles.maps}>
				{props.maps.slice(0, max()).map((map) => (
					<div class={[styles.map, { [styles.mapLost]: map.isWin === false }]}>
						<StageImage
							stageId={map.stageId}
							class={styles.mapStage}
							containerClassName={styles.mapStageContainer}
							width={160}
						/>
						<span class={styles.mapOverlay} />
						<ModeImage mode={map.mode} size={16} class={styles.mapMode} />
						{map.isWin !== undefined ? (
							<span class={styles.mapResult}>
								<WinLoss isWin={map.isWin} />
							</span>
						) : null}
					</div>
				))}
			</div>
			{props.maps.length > max() ? (
				<div class="text-xs text-lighter">
					+{props.maps.length - max()} more maps
				</div>
			) : null}
		</>
	);
}

export function WeaponSlot(props: { weaponSplId: MainWeaponId | null }) {
	return (
		<span class={styles.weaponSlot}>
			{props.weaponSplId !== null ? (
				<WeaponImage
					weaponSplId={props.weaponSplId}
					variant="build"
					size={24}
				/>
			) : (
				<UnknownWeaponImage size={24} />
			)}
		</span>
	);
}

export function UnknownWeaponImage(props: { size: number }) {
	return (
		<OutlinedImage
			path={abilityImageUrl("UNKNOWN")}
			alt="Unknown weapon"
			size={props.size}
		/>
	);
}

export function WeaponName(props: { weaponSplId: MainWeaponId }) {
	const { t } = useTranslation(["weapons"]);

	return <>{t(`weapons:MAIN_${props.weaponSplId}`)}</>;
}

export function StageName(props: { stageId: StageId }) {
	const { t } = useTranslation(["game-misc"]);

	return <>{t(`game-misc:STAGE_${props.stageId}`)}</>;
}

export function TournamentRow(props: {
	tournament?: {
		tournamentId: number | null;
		tournamentStatus: TournamentStatus | null;
		name: string;
		logoUrl: string;
		organizationName: string | null;
		startsAt: number | null;
	};
}) {
	return (
		<>
			{props.tournament?.tournamentId ? (
				<div class={styles.tournamentRow}>
					<LogoAvatar
						url={props.tournament.logoUrl}
						name={props.tournament.name}
						size="xs"
					/>
					<div class={styles.grow}>
						<a
							href={tournamentLandingPage({
								tournamentId: props.tournament.tournamentId,
								status: props.tournament.tournamentStatus,
							})}
							class={styles.strongLink}
						>
							{props.tournament.name}
						</a>
						<div class="text-xs text-lighter">
							{props.tournament.organizationName && props.tournament.startsAt
								? `${props.tournament.organizationName} · `
								: props.tournament.organizationName}
							{props.tournament.startsAt ? (
								<span class="whitespace-nowrap">
									<LocaleTime
										inline
										date={props.tournament.startsAt}
										options={{
											weekday: "short",
											month: "short",
											day: "numeric",
										}}
									/>
								</span>
							) : null}
						</div>
					</div>
				</div>
			) : null}
		</>
	);
}

export function DateBlock(props: { at: number }) {
	return (
		<div class={styles.dateBlock}>
			<div class={styles.dateBlockTop}>
				<LocaleTime date={props.at} options={{ month: "short" }} />
			</div>
			<div class={styles.dateBlockDay}>
				<LocaleTime date={props.at} options={{ day: "numeric" }} />
			</div>
		</div>
	);
}

export function DayTime(props: { at: number }) {
	return (
		<LocaleTime
			inline
			date={props.at}
			options={{
				weekday: "short",
				month: "short",
				day: "numeric",
				hour: "numeric",
				minute: "2-digit",
			}}
		/>
	);
}

/** Short English relative time against the feed's own "now", e.g. "3h ago". */
export function relativeTime(at: number, now: number) {
	const seconds = now - at;
	if (seconds < 0) return `in ${durationText(-seconds)}`;
	if (seconds < 90) return "just now";

	return `${durationText(seconds)} ago`;
}

/** Short English duration, e.g. "45m" or "3d". */
export function durationText(seconds: number) {
	if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m`;
	if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;

	return `${Math.round(seconds / 86400)}d`;
}

export function ordinalPlacement(placement: number) {
	const suffixes = ["th", "st", "nd", "rd"];
	const lastTwo = placement % 100;

	return `${placement}${suffixes[(lastTwo - 20) % 10] ?? suffixes[lastTwo] ?? suffixes[0]}`;
}

/** English count with its noun pluralized, e.g. "1 team" or "3 teams". */
export function countText(
	count: number,
	singular: string,
	plural = `${singular}s`,
) {
	return `${count} ${count === 1 ? singular : plural}`;
}

/** English number with thousands separators, e.g. "100,000". */
export function groupedNumber(value: number) {
	return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function tierLabel(tier: { name: string; isPlus: boolean }) {
	return `${tier.name[0]}${tier.name.slice(1).toLowerCase()}${tier.isPlus ? "+" : ""}`;
}

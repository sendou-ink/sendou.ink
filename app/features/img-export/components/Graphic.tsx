import { dynamic, type JSX } from "@solidjs/web";
import {
	type Accessor,
	children,
	createContext,
	For,
	Show,
	useContext,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Flag } from "~/components/Flag";
import { SpecialWeaponImage, WeaponImage } from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { Placement } from "~/components/Placement";
import { QRCodeSVG } from "~/components/QRCodeSVG";
import { weaponKits } from "~/features/build-analyzer/data/weapon-kits";
import type { FormattableTime } from "~/hooks/intl/useDateTimeFormat";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import type { PointInTime } from "~/utils/dates";
import styles from "./Graphic.module.css";

const GRAPHIC_DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "long",
	year: "numeric",
};

/** ~2px per module; the lengths are byte capacities of the QR versions at "L" error correction. */
const QR_CODE_SIZE_BREAKPOINTS = [
	{ maxUrlLength: 106, size: 56 },
	{ maxUrlLength: 271, size: 84 },
	{ maxUrlLength: 523, size: 116 },
] as const;

const QR_CODE_SIZE_MAX = 144;

/** URL the QR code links to, provided by `ImageExportDialog` (null = no QR code); an accessor since it follows the dialog's settings */
export const GraphicQrCodeContext = createContext<Accessor<string | null>>(
	() => null,
);

export interface GraphicPlayer {
	name: string;
	countryCode?: string;
}

export interface GraphicTeam {
	name: string;
	logoUrl?: string;
	seed?: number;
	players: GraphicPlayer[];
	weapons: MainWeaponId[];
}

export function GraphicContainer(props: {
	children: JSX.Element;
	width?: number;
	/** Overrides the container's own styles (e.g. its padding or background) */
	class?: string;
}) {
	const qrCodeUrl = useContext(GraphicQrCodeContext);

	return (
		<div
			class={[styles.container, props.class]}
			style={props.width ? { width: `${props.width}px` } : undefined}
		>
			{props.children}
			<Show when={qrCodeUrl()}>
				{(url) => (
					<div class={styles.qrCodeRow}>
						<div class={styles.qrCode}>
							<QRCodeSVG value={url()} size={qrCodeSize(url())} />
						</div>
					</div>
				)}
			</Show>
		</div>
	);
}

type GraphicHeaderProps = {
	titleRow: JSX.Element;
	subtitle: JSX.Element;
	trailing?: JSX.Element;
	/** Align the trailing content with the title instead of the title + subtitle block */
	alignTrailingWithTitle?: boolean;
} & (
	| { avatarUrl?: string; identiconInput: string; leading?: never }
	| { leading: JSX.Element; avatarUrl?: never; identiconInput?: never }
);

export function GraphicHeader(props: GraphicHeaderProps) {
	const trailing = children(() => props.trailing);
	const trailingContent = () =>
		trailing() ? <div class={styles.headerTrailing}>{trailing()}</div> : null;

	return (
		<header class={styles.header}>
			{props.leading ?? (
				<Avatar
					url={props.avatarUrl}
					identiconInput={props.identiconInput ?? ""}
					size="sm"
					alt=""
				/>
			)}
			<div class={styles.headerText}>
				<div class={styles.headerTitleRow}>
					{props.titleRow}
					{props.alignTrailingWithTitle ? trailingContent() : null}
				</div>
				{props.subtitle}
			</div>
			{props.alignTrailingWithTitle ? null : trailingContent()}
		</header>
	);
}

export function GraphicTitle(props: { children: JSX.Element }) {
	return <span class={[styles.headerTitle, "truncate"]}>{props.children}</span>;
}

export function GraphicDateSubtitle(props: { date: PointInTime }) {
	return (
		<LocaleTime
			date={props.date}
			options={GRAPHIC_DATE_FORMAT_OPTIONS}
			class={styles.headerSubtitle}
		/>
	);
}

export function GraphicDateRangeSubtitle(props: {
	from: FormattableTime;
	to: FormattableTime;
}) {
	return (
		<LocaleTimeRange
			from={props.from}
			to={props.to}
			options={GRAPHIC_DATE_FORMAT_OPTIONS}
			class={styles.headerSubtitle}
		/>
	);
}

export function GraphicBoxLabel(props: {
	class?: string;
	children: JSX.Element;
}) {
	return <div class={[styles.boxLabel, props.class]}>{props.children}</div>;
}

export function GraphicTeamsList(props: { children: JSX.Element }) {
	return <ol class={styles.teamsList}>{props.children}</ol>;
}

export function GraphicTeamRow(props: {
	team: GraphicTeam;
	leading?: JSX.Element;
	highlighted?: boolean;
	class?: string;
	as?: "li" | "div";
}) {
	const Root = dynamic(() => props.as ?? "li");

	return (
		<Root
			class={[
				styles.teamRow,
				props.class,
				{ [styles.teamRowFirst]: props.highlighted },
			]}
		>
			{props.leading}
			<div class={styles.avatarCell}>
				<Avatar
					url={props.team.logoUrl}
					identiconInput={props.team.name}
					size="sm"
					alt=""
				/>
				<Show when={typeof props.team.seed === "number"}>
					<div class={styles.teamSeed}>#{props.team.seed}</div>
				</Show>
			</div>
			<div class={styles.teamInfo}>
				<div class={[styles.teamName, "truncate"]}>{props.team.name}</div>
				<div class={styles.playersList}>
					<For each={props.team.players} keyed={false}>
						{(player) => <GraphicPlayerChip player={player()} />}
					</For>
				</div>
			</div>
			<Show when={props.team.weapons.length > 0}>
				<div class={styles.weapons}>
					<For each={props.team.weapons} keyed={false}>
						{(weaponSplId) => (
							<div class={styles.weaponKit}>
								<WeaponImage
									weaponSplId={weaponSplId()}
									variant="badge"
									size={38}
								/>
								<SpecialWeaponImage
									specialWeaponId={weaponKits[weaponSplId()].specialWeaponId}
									size={24}
								/>
							</div>
						)}
					</For>
				</div>
			</Show>
		</Root>
	);
}

/** Must stay a `span`: the export freezes block widths and would clip the content-sized name. */
export function GraphicPlayerChip(props: { player: GraphicPlayer }) {
	return (
		<span class={styles.player}>
			<Show when={props.player.countryCode}>
				{(countryCode) => <Flag countryCode={countryCode()} tiny />}
			</Show>
			<span class={styles.playerName}>{props.player.name}</span>
		</span>
	);
}

export function GraphicPlacementCell(props: { placement: number }) {
	return (
		<div class={[styles.placement, placementAccentClass(props.placement)]}>
			<Placement placement={props.placement} textOnly />
		</div>
	);
}

export function GraphicStatsRow(props: { children: JSX.Element }) {
	return <div class={styles.statsRow}>{props.children}</div>;
}

export function GraphicStat(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.stat}>
			<div class={styles.boxLabel}>{props.label}</div>
			<div class={styles.statValue}>{props.children}</div>
		</div>
	);
}

export function GraphicWonLost(props: { won: number; lost: number }) {
	return (
		<>
			<span class={styles.statWin}>{props.won}</span>
			<span class={styles.statSeparator}>-</span>
			<span class={styles.statLoss}>{props.lost}</span>
		</>
	);
}

export function GraphicScore(props: {
	ownScore: number;
	opponentScore: number;
}) {
	return (
		<div
			class={[
				styles.score,
				props.ownScore > props.opponentScore
					? styles.scoreWin
					: styles.scoreLoss,
			]}
		>
			{props.ownScore}-{props.opponentScore}
		</div>
	);
}

export function GraphicSectionDivider(props: {
	children: JSX.Element;
	as?: "div" | "li";
}) {
	const Root = dynamic(() => props.as ?? "div");

	return <Root class={styles.sectionDivider}>{props.children}</Root>;
}

export function GraphicFooter(props: { children: JSX.Element }) {
	return <footer class={styles.footer}>{props.children}</footer>;
}

export function GraphicSiteUrl(props: { path: string }) {
	return (
		<div>
			sendou<span class={styles.footerAccent}>.ink</span>
			{props.path}
		</div>
	);
}

function qrCodeSize(url: string) {
	for (const breakpoint of QR_CODE_SIZE_BREAKPOINTS) {
		if (url.length <= breakpoint.maxUrlLength) {
			return breakpoint.size;
		}
	}
	return QR_CODE_SIZE_MAX;
}

function placementAccentClass(placement: number) {
	switch (placement) {
		case 1:
			return styles.placementFirst;
		case 2:
			return styles.placementSecond;
		case 3:
			return styles.placementThird;
		default:
			return undefined;
	}
}

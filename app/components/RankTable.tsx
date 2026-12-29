/** Rows of ranked entries (rank, avatar, weapon, name, power) for the leaderboards and X Rank top search pages. */

import type { JSX } from "@solidjs/web";
import { WeaponImage } from "~/components/Image";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import styles from "./RankTable.module.css";

export function RankTable(props: { children: JSX.Element }) {
	return <div class={styles.table}>{props.children}</div>;
}

export function RankTableRow(props: {
	to?: string;
	testId?: string;
	children: JSX.Element;
}) {
	return (
		<>
			{props.to ? (
				<a href={props.to} class={styles.row} data-testid={props.testId}>
					{props.children}
				</a>
			) : (
				<div class={styles.row}>{props.children}</div>
			)}
		</>
	);
}

/** Row that separates the rows above and below it, e.g. to mark a cutoff point */
export function RankTableDividerRow(props: { children: JSX.Element }) {
	return <div class={[styles.row, styles.dividerRow]}>{props.children}</div>;
}

export function RankTableInnerRow(props: { children: JSX.Element }) {
	return <div class={styles.innerRow}>{props.children}</div>;
}

export function RankTableRank(props: { children: JSX.Element }) {
	return <div class={styles.rank}>{props.children}</div>;
}

export function RankTableName(props: { children: JSX.Element }) {
	return <div class={styles.name}>{props.children}</div>;
}

export function RankTableWeaponImage(props: { weaponSplId: MainWeaponId }) {
	return (
		<WeaponImage
			class={styles.weapon}
			variant="build"
			weaponSplId={props.weaponSplId}
			width={32}
			height={32}
		/>
	);
}

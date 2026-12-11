// twin-of: LobbyRolledWeapons.tsx@d6795e0b9c3b
import { WeaponPool } from "~/components/match-page/WeaponPool";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import styles from "./LobbyRolledWeapons.module.css";

/**
 * A side's weapons from the weapon randomizer, names in a popover. The viewer's own team's is highlighted and the
 * opponent's faded, `isOwnTeam` being `null` for a viewer not playing. `narrowLabel` names the side in a narrow
 * container, where it no longer sits next to the side's name.
 */
export function LobbyRolledWeapons(props: {
	weapons: MainWeaponId[];
	isOwnTeam: boolean | null;
	narrowLabel?: string;
}) {
	return (
		<div class={styles.root} data-testid="lobby-rolled-weapons">
			{props.narrowLabel ? (
				<span class={styles.narrowLabel}>{props.narrowLabel}</span>
			) : null}
			<div
				class={[
					styles.weapons,
					{
						[styles.own]: props.isOwnTeam === true,
						[styles.opponent]: props.isOwnTeam === false,
					},
				]}
			>
				<WeaponPool weapons={props.weapons} size={28} />
			</div>
		</div>
	);
}

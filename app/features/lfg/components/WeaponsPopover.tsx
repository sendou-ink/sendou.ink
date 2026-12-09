import { SendouButton } from "~/components/elements/Button";
import { WeaponImage } from "~/components/Image";
import { WeaponSelect } from "~/components/WeaponSelect";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { LFG } from "../lfg-constants";

/** Weapon filter's popover content: a picker adding weapons (dropping the oldest past the limit) and the picked ones, each removed on click. */
export function WeaponsPopover({
	weapons,
	onChange,
}: {
	weapons: MainWeaponId[];
	onChange: (weapons: MainWeaponId[]) => void;
}) {
	return (
		<div className="stack sm">
			<WeaponSelect
				disabledWeaponIds={weapons}
				onChange={(weaponId) =>
					onChange(
						weapons.length >= LFG.MAX_WEAPON_FILTERS
							? [...weapons.slice(1, LFG.MAX_WEAPON_FILTERS), weaponId]
							: [...weapons, weaponId],
					)
				}
				key={weapons.join("-")}
			/>
			{weapons.length > 0 ? (
				<div className="stack horizontal sm flex-wrap">
					{weapons.map((weapon) => (
						<SendouButton
							key={weapon}
							variant="minimal"
							onClick={() =>
								onChange(weapons.filter((weaponId) => weaponId !== weapon))
							}
						>
							<WeaponImage weaponSplId={weapon} size={32} variant="badge" />
						</SendouButton>
					))}
				</div>
			) : null}
		</div>
	);
}

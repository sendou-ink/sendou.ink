import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { render } from "~/utils/test-render";
import { WeaponLanding } from "./WeaponLanding";

const weapons = () =>
	([0, 1, 10] as MainWeaponId[]).map((id) => ({
		id,
		subWeaponId: 0 as const,
		specialWeaponId: 1 as const,
	}));

test("keeps the weapon rows when the weapons are refetched", async () => {
	const [data, setData] = createSignal(weapons());
	const screen = await render(() => (
		<WeaponLanding
			title="Builds"
			backTo="/"
			weapons={data()}
			weaponPoolIds={[]}
			weaponHref={(id) => `/weapon/${id}`}
			categoryHref={(category) => `/?category=${category}`}
			navItem="builds"
		/>
	));
	const rows = weaponRows(screen.container);
	expect(rows).toHaveLength(3);

	setData(weapons());
	flush();

	const rowsAfter = weaponRows(screen.container);
	expect(rows.every((row, i) => row === rowsAfter[i])).toBe(true);
});

function weaponRows(container: HTMLElement) {
	return [...container.querySelectorAll('a[href^="/weapon/"]')];
}

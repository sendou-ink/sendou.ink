// usage: pnpm exec vite-node scripts/replace-weapon-names.ts [path to assets/img of the assets repo]

import fs from "node:fs";
import path from "node:path";
import { logger } from "~/utils/logger";
import { assetsImgFolderPaths, loadWeaponInfoMain } from "./utils";

const weapons = loadWeaponInfoMain();

const WEAPON_IMG_FOLDERS = [
	"main-weapons",
	"main-weapons-outlined",
	"main-weapons-outlined-2",
	"main-weapons-outlined-3",
];

const NUMBERED_FILE_NAME_REGEX = /^\d+\.\w+$/;

async function main() {
	for (const [i, dir] of assetsImgFolderPaths(WEAPON_IMG_FOLDERS).entries()) {
		const files = await fs.promises.readdir(dir);

		for (const file of files) {
			// skip if already replaced
			if (NUMBERED_FILE_NAME_REGEX.test(file)) continue;

			const differentLevelBadge = (fileName: string) => {
				if (i === 1 && fileName.includes("Lv01")) return true;
				if (i === 2 && fileName.includes("Lv00")) return true;
				if (i === 3 && fileName.includes("Lv00")) return true;
				if (i === 3 && fileName.includes("Lv01")) return true;

				// ver 10.0.0
				if (fileName.includes("Lv02")) return true;
				if (fileName.includes("Lv03")) return true;
				if (fileName.includes("Lv04")) return true;
				if (fileName.includes("Lv05")) return true;
				if (i !== 3 && fileName.includes("Lv06")) return true;

				return false;
			};

			if (file.includes(".webp") || differentLevelBadge(file)) {
				await fs.promises.unlink(path.join(dir, file));
				continue;
			}

			const weapon = (weapons as Array<{ __RowId: string; Id: number }>).find(
				(candidate) =>
					file.includes(`${candidate.__RowId}.`) ||
					file.includes(`${candidate.__RowId}_`),
			);

			if (!weapon) {
				await fs.promises.unlink(path.join(dir, file));
				continue;
			}

			fs.renameSync(path.join(dir, file), path.join(dir, `${weapon.Id}.png`));
		}
	}

	logger.info("done with all");
}

void main();

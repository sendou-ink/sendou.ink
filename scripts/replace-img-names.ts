// usage: pnpm exec vite-node scripts/replace-img-names.ts [path to assets/img of the assets repo]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { assetsImgFolderPaths } from "./utils";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEAR_JSON_PATH = path.join(__dirname, "output", "gear.json");

const GEAR_SLOTS = ["head", "clothes", "shoes"] as const;

async function main() {
	const gear = JSON.parse(fs.readFileSync(GEAR_JSON_PATH, "utf8"));
	const gearSlotDirPaths = assetsImgFolderPaths(
		GEAR_SLOTS.map((gearSlot) => path.join("gear", gearSlot)),
	);

	for (const [i, gearSlot] of GEAR_SLOTS.entries()) {
		const gearSlotDirPath = gearSlotDirPaths[i];
		const files = await fs.promises.readdir(gearSlotDirPath);

		const type =
			gearSlot === "head" ? "Hed" : gearSlot === "shoes" ? "Shs" : "Clt";

		for (const file of files) {
			// did we already replace the name
			if (
				!file.startsWith("Shs") &&
				!file.startsWith("Clt") &&
				!file.startsWith("Hed")
			) {
				continue;
			}

			if (file.endsWith(".webp")) {
				fs.unlinkSync(path.join(gearSlotDirPath, file));
				continue;
			}

			const internalName = file.replace(".png", "").split("_")[1];
			invariant(internalName);

			const gearId = gear.find(
				(g: any) => g.internalName === internalName && g.type === type,
			)?.id;

			if (typeof gearId !== "number") {
				fs.unlinkSync(path.join(gearSlotDirPath, file));
				continue;
			}

			fs.renameSync(
				path.join(gearSlotDirPath, file),
				path.join(gearSlotDirPath, `${gearId}.png`),
			);
		}
	}

	logger.info("done with all");
}

void main();

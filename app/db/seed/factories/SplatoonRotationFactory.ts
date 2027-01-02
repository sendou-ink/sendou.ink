import type { TablesInsertable } from "~/db/tables";
import * as SplatoonRotationRepository from "~/features/splatoon-rotations/SplatoonRotationRepository.server";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { faker } from "../core/faker";

type Rotation = Omit<TablesInsertable["SplatoonRotation"], "id">;

const ROTATION_TYPES = ["SERIES", "OPEN", "X"] as const;
const ROTATIONS_PER_TYPE = 12;
const SLOT_HOURS = 2;

/** Schedule starting from the current two-hour slot, same write as the rotation sync routine. */
export function replaceAll() {
	const currentSlotStartsAt = Temporal.Now.instant().round({
		smallestUnit: "hour",
		roundingIncrement: SLOT_HOURS,
		roundingMode: "floor",
	});

	const rotations: Rotation[] = ROTATION_TYPES.flatMap((type) =>
		Array.from({ length: ROTATIONS_PER_TYPE }, (_, slot) => {
			const [stageId1, stageId2] = faker.helpers.arrayElements(stageIds, 2);

			return {
				type,
				mode: faker.helpers.arrayElement(rankedModesShort),
				stageId1,
				stageId2,
				startsAt: currentSlotStartsAt.add({ hours: slot * SLOT_HOURS }),
				endsAt: currentSlotStartsAt.add({ hours: (slot + 1) * SLOT_HOURS }),
			};
		}),
	);

	return SplatoonRotationRepository.replaceAll(rotations);
}

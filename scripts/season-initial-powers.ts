import * as R from "remeda";
import { db } from "~/db/sql";
import * as SeasonSeeding from "~/features/mmr/core/SeasonSeeding";
import * as SkillRepository from "~/features/mmr/SkillRepository.server";
import { freshUserSkills } from "~/features/mmr/tiered.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";

const rawNth = process.argv[2]?.trim();

invariant(rawNth, "nth of new season needed (argument 1)");

const nth = Number(rawNth);
invariant(!Number.isNaN(nth), "nth of new season must be a number");

invariant(
	await SkillRepository.existsBySeason(nth - 1),
	`No skills for season ${nth - 1}`,
);
invariant(
	!(await SkillRepository.existsBySeason(nth)),
	`Skills for season ${nth} already exist`,
);

const idsOfActiveMatches = (
	await db
		.selectFrom("GroupMatch")
		.leftJoin("Skill", "Skill.groupMatchId", "GroupMatch.id")
		.select("GroupMatch.id")
		.where("Skill.id", "is", null)
		.execute()
).map((row) => row.id);

invariant(
	idsOfActiveMatches.length === 0,
	`There are active matches: (ids: ${idsOfActiveMatches.join(", ")})`,
);

const seasons: Record<number, SeasonSeeding.SeasonPlayer[]> = {};
for (let season = nth - 1; season >= 0; season--) {
	const { userSkills } = await freshUserSkills(season);
	const skills = await SkillRepository.findLatestUserSkillsBySeason(season);

	seasons[season] = skills.map((skill) => ({
		userId: skill.userId as number,
		mu: skill.mu,
		matchesCount: skill.matchesCount,
		tier: userSkills[skill.userId as number].tier,
	}));
}

const plusMembers = await db
	.selectFrom("PlusTier")
	.select(["PlusTier.userId", "PlusTier.tier as plusTier"])
	.execute();

const newSkills = SeasonSeeding.initialSkills({
	nth,
	seasons,
	plusMembers,
}).map((skill) => ({ ...skill, season: nth }));

await db.transaction().execute(async (trx) => {
	for (const skill of newSkills) {
		await SkillRepository.addInitialSkill(skill, trx);
	}
	// biome-ignore lint/plugin: a new season starts with every group inactive
	await trx.updateTable("Group").set({ status: "INACTIVE" }).execute();
});

logger.info(
	`Done adding new skills for season ${nth} (${newSkills.length} added)`,
);
for (const [mu, count] of Object.entries(
	R.countBy(newSkills, (skill) => skill.mu.toFixed(2)),
).sort(([a], [b]) => Number(b) - Number(a))) {
	logger.info(`mu ${mu}: ${count}`);
}

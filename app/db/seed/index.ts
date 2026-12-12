import { deleteAllRows } from "~/db/wipe";
import * as FeedIndexer from "~/features/feed/core/FeedIndexer.server";
import { clearAllTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { withoutInfoLogs } from "~/utils/logger";
import { resetFactories } from "./core/defineFactory";
import { resetFaker } from "./core/faker";
import { seedAvailability } from "./dev/availability";
import { seedBadgeOwnerWidgets, seedBadges } from "./dev/badges";
import { seedBuilds } from "./dev/builds";
import { seedCalendarEvents } from "./dev/calendar";
import { seedHelpdesk } from "./dev/helpdesk";
import { seedResultHighlights } from "./dev/highlights";
import { seedLobbies } from "./dev/lobbies";
import { seedMapNotes } from "./dev/map-notes";
import { seedMisc } from "./dev/misc";
import { seedOrganizations } from "./dev/organizations";
import { seedPlus } from "./dev/plus";
import { seedScrimsAndLFG } from "./dev/scrims-lfg";
import { seedSendouQ } from "./dev/sendouq";
import { seedTeams } from "./dev/teams";
import { seedTestTournament, seedTournaments } from "./dev/tournaments";
import { seedSpecialTrophies, seedTrophies } from "./dev/trophies";
import { seedUsers } from "./dev/users";
import { seedVods } from "./dev/vods";

export async function seed() {
	await deleteAllRows();
	resetFactories();

	const users = await runModule(() => seedUsers());
	const badges = await runModule(() => seedBadges(users));
	const organizations = await runModule(() => seedOrganizations(users));
	const trophies = await runModule(() =>
		seedTrophies({ users, organizations }),
	);
	const teams = await runModule(() => seedTeams(users));
	const calendarEvents = await runModule(() =>
		seedCalendarEvents(users, badges),
	);
	const tournaments = await runModule(() =>
		seedTournaments({ users, organizations, badges, teams, trophies }),
	);
	await runModule(() =>
		seedResultHighlights({ users, calendarEvents, tournaments }),
	);
	const sendouq = await runModule(() => seedSendouQ(users, teams));
	await runModule(() => seedPlus(users));
	await runModule(() => seedBuilds(users));
	await runModule(() => seedMapNotes(users));
	const scrims = await runModule(() => seedScrimsAndLFG(users, teams));
	await runModule(() => seedLobbies(users));
	await runModule(() => seedVods(users));
	const misc = await runModule(() => seedMisc({ users, sendouq, tournaments }));
	await runModule(() => seedSpecialTrophies());
	await runModule(() => seedBadgeOwnerWidgets());
	await runModule(() =>
		seedAvailability({ users, teams, tournaments, scrims, misc }),
	);
	await runModule(() => seedHelpdesk({ users, tournaments }));
	await runModule(() => seedTestTournament(users));
	await runModule(() => FeedIndexer.run());

	clearAllTournamentDataCache();
}

function runModule<T>(module: () => Promise<T>) {
	resetFaker();

	return withoutInfoLogs(module);
}

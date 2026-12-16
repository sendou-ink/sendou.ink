/**
 * The resource routes: route modules without a component (the public API, `/sse`, auth callbacks,
 * images, feeds…) by their path pattern. `glue/resource-routes.server.ts` serves them, calling the
 * module's `loader` for GET/HEAD and its `action` otherwise, inside the route's `middleware`.
 *
 * A new resource route gets an entry here and its pattern in `RESOURCE_PATTERNS` (or
 * `DEV_RESOURCE_PATTERNS`) of `routes.ts`, which makes in-app links to it load a document. The type
 * below fails the type check when the two lists disagree.
 */
import type { DEV_RESOURCE_PATTERNS, RESOURCE_PATTERNS } from "./routes";

/** A resource route's module and the middleware it runs inside, outermost first. */
export interface ResourceRouteEntry {
	load: () => Promise<unknown>;
	middleware?: () => Promise<unknown[]>;
}

type ResourcePattern =
	| (typeof RESOURCE_PATTERNS)[number]
	| (typeof DEV_RESOURCE_PATTERNS)[number]
	// the index of the tournament page: its loader redirects, links navigate to it in-app (`loaderOnlyPage`)
	| "/to/:id";

const publicApi = async () => [
	(await import("./features/api-public/api-cors-middleware.server"))
		.apiCorsMiddleware,
	(await import("./features/api-public/api-auth-middleware.server"))
		.apiAuthMiddleware,
];
const userPage = async () => [
	(await import("./features/user-page/user-page-middleware.server"))
		.userPageMiddleware,
];
const streamQueueSubmitter = async () => [
	(
		await import("./utils/request-context-middleware.server")
	).submitterPageContextMiddleware((params) => `/to/${params.id}/admin/stream`),
];
const timezone = async () => [
	(await import("./features/timezone/timezone-middleware.server"))
		.timezoneMiddleware,
];
const englishOnly = async () => [
	(await import("./modules/i18n/i18next.server")).fixedLanguageMiddleware("en"),
];

export const resourceRoutes: Record<ResourcePattern, ResourceRouteEntry> = {
	"/patrons-list": {
		load: () => import("./features/front-page/routes/patrons-list"),
	},
	"/health": { load: () => import("./features/health/routes/health") },
	"/sidenav": { load: () => import("./features/layout/routes/sidenav") },
	"/avatar-accessory": {
		load: () => import("./features/avatar-accessory/routes/avatar-accessory"),
	},
	"/avatar-accessory/download": {
		load: () =>
			import("./features/avatar-accessory/routes/avatar-accessory.download"),
	},
	"/sse": { load: () => import("./features/events/routes/sse") },
	"/sse/:connectionId/topics": {
		load: () => import("./features/events/routes/sse.$connectionId.topics"),
	},
	"/sse/:connectionId/presence": {
		load: () => import("./features/presence/routes/sse.$connectionId.presence"),
	},
	"/presence/activity": {
		load: () => import("./features/presence/routes/presence.activity"),
	},
	"/presence/choice": {
		load: () => import("./features/presence/routes/presence.choice"),
	},
	"/notifications/seen": {
		load: () => import("./features/notifications/routes/notifications.seen"),
	},
	"/notifications/subscribe": {
		load: () =>
			import("./features/notifications/routes/notifications.subscribe"),
	},
	"/user-card/:id": {
		load: () => import("./features/user-card/routes/user-card.$id"),
	},
	"/user-card/:id/friendship": {
		load: () => import("./features/user-card/routes/user-card.$id.friendship"),
	},
	"/user-card/:id/note": {
		load: () => import("./features/user-card/routes/user-card.$id.note"),
	},
	"/user-report/:id": {
		load: () => import("./features/user-report/routes/user-report.$id"),
	},
	"/events.ics": {
		load: () => import("./features/calendar/routes/events.ics"),
	},
	"/search": { load: () => import("./features/search/routes/search") },
	"/u/:identifier/seasons/summary-graphic": {
		load: () =>
			import(
				"./features/user-page/routes/u.$identifier.seasons.summary-graphic"
			),
		middleware: userPage,
	},
	"/trophies/:id/wins/:userId": {
		load: () => import("./features/trophies/routes/trophies.$id.wins.$userId"),
	},
	"/trophies/:id/model": {
		load: () => import("./features/trophies/routes/trophies.$id.model"),
	},
	"/trophies/:id/tournaments": {
		load: () => import("./features/trophies/routes/trophies.$id.tournaments"),
	},
	"/trophies/:id/placements/:userId": {
		load: () =>
			import("./features/trophies/routes/trophies.$id.placements.$userId"),
	},
	"/trophies/:id/backfill/:seriesId": {
		load: () =>
			import("./features/trophies/routes/trophies.$id.backfill.$seriesId"),
	},
	"/calendar/venue-search": {
		load: () => import("./features/calendar/routes/calendar.venue-search"),
	},
	"/calendar.ics": {
		load: () => import("./features/calendar/routes/calendar.ics"),
	},
	"/map-notes": { load: () => import("./features/map-notes/routes/map-notes") },
	"/to/search": {
		load: () => import("./features/tournament/routes/to.search"),
	},
	"/to/:id/stations/display/stream": {
		load: () =>
			import(
				"./features/tournament-stations/routes/to.$id.stations.display.stream"
			),
	},
	"/to/:id/stream-queue": {
		load: () =>
			import("./features/tournament-stream-queue/routes/to.$id.stream-queue"),
		middleware: streamQueueSubmitter,
	},
	"/to/:id": {
		load: () => import("./features/tournament/routes/to.$id.index"),
	},
	"/to/:id/admin/import-teams": {
		load: () =>
			import("./features/tournament-admin/routes/to.$id.admin.import-teams"),
	},
	"/to/:id/teams/:tid/comps": {
		load: () => import("./features/tournament/routes/to.$id.teams.$tid.comps"),
	},
	"/to/:id/subs": {
		load: () => import("./features/tournament-subs/routes/to.$id.subs"),
	},
	"/to/:id/broadcast/:channel/stream": {
		load: () =>
			import(
				"./features/broadcast-cast/routes/to.$id.broadcast.$channel.stream"
			),
	},
	"/to/:id/broadcast/:channel/signal": {
		load: () =>
			import("./features/broadcast/routes/to.$id.broadcast.$channel.signal"),
	},
	"/to/:id/broadcast/:channel/game": {
		load: () =>
			import("./features/broadcast-cast/routes/to.$id.broadcast.$channel.game"),
	},
	"/broadcast/program/stream": {
		load: () =>
			import("./features/broadcast-cast/routes/broadcast.program.stream"),
	},
	"/broadcast/scanner": {
		load: () => import("./features/broadcast-cast/routes/broadcast.scanner"),
	},
	"/art/tags": { load: () => import("./features/art/routes/art.tags") },
	"/friends-for-adding": {
		load: () => import("./features/sendouq/routes/friends-for-adding"),
	},
	"/weapon-usage": {
		load: () => import("./features/sendouq/routes/weapon-usage"),
	},
	"/api/chat/rooms": {
		load: () => import("./features/chat/routes/api.chat.rooms"),
	},
	"/api/chat/rooms/:id": {
		load: () => import("./features/chat/routes/api.chat.rooms.$id"),
	},
	"/api/chat/rooms/:id/messages": {
		load: () => import("./features/chat/routes/api.chat.rooms.$id.messages"),
	},
	"/api/chat/rooms/:id/read": {
		load: () => import("./features/chat/routes/api.chat.rooms.$id.read"),
	},
	"/api/chat/rooms/:id/mentions/seen": {
		load: () =>
			import("./features/chat/routes/api.chat.rooms.$id.mentions.seen"),
	},
	"/api/chat/custom-images": {
		load: () => import("./features/chat/routes/api.chat.custom-images"),
	},
	"/link-embed/*": {
		load: () => import("./features/chat/routes/link-embed.$"),
	},
	"/api/voice/rooms/:id": {
		load: () => import("./features/voice/routes/api.voice.rooms.$id"),
	},
	"/api/voice/telemetry": {
		load: () => import("./features/voice/routes/api.voice.telemetry"),
	},
	"/api/voice/webhook": {
		load: () => import("./features/voice/routes/api.voice.webhook"),
	},
	"/api/layout": { load: () => import("./features/layout/routes/api.layout") },
	"/api/notifications": {
		load: () => import("./features/notifications/routes/api.notifications"),
	},
	"/api/status": {
		load: () => import("./features/global-status/routes/api.status"),
	},
	"/plus/list": {
		load: () => import("./features/plus-voting/routes/plus.list"),
	},
	"/end-season": {
		load: () => import("./features/api-private/routes/end-season"),
	},
	"/patrons": { load: () => import("./features/api-private/routes/patrons") },
	"/progress-lobby": {
		load: () => import("./features/api-private/routes/progress-lobby"),
	},
	"/refresh-caches": {
		load: () => import("./features/api-private/routes/refresh-caches"),
	},
	"/run-routine": {
		load: () => import("./features/api-private/routes/run-routine"),
	},
	"/set-plus-voting-active": {
		load: () => import("./features/api-private/routes/set-plus-voting-active"),
	},
	"/ingest": {
		load: () => import("./features/scanner-ingest/routes/scanner-ingest"),
	},
	"/api/user/:identifier": {
		load: () => import("./features/api-public/routes/user.$identifier"),
		middleware: publicApi,
	},
	"/api/user/:identifier/ids": {
		load: () => import("./features/api-public/routes/user.$identifier.ids"),
		middleware: publicApi,
	},
	"/api/user/:userId/active-match": {
		load: () =>
			import("./features/api-public/routes/user.$userId.active-match"),
		middleware: publicApi,
	},
	"/api/calendar/:year/:week": {
		load: () => import("./features/api-public/routes/calendar.$year.$week"),
		middleware: publicApi,
	},
	"/api/sendouq/active-match/:userId": {
		load: () =>
			import("./features/api-public/routes/sendouq.active-match.$userId"),
		middleware: publicApi,
	},
	"/api/sendouq/match/:matchId": {
		load: () => import("./features/api-public/routes/sendouq.match.$matchId"),
		middleware: publicApi,
	},
	"/api/tournament/:id": {
		load: () => import("./features/api-public/routes/tournament.$id"),
		middleware: publicApi,
	},
	"/api/tournament/:id/matches": {
		load: () => import("./features/api-public/routes/tournament.$id.matches"),
		middleware: publicApi,
	},
	"/api/tournament/:id/teams": {
		load: () => import("./features/api-public/routes/tournament.$id.teams"),
		middleware: publicApi,
	},
	"/api/tournament/:id/players": {
		load: () => import("./features/api-public/routes/tournament.$id.players"),
		middleware: publicApi,
	},
	"/api/tournament/:id/casted": {
		load: () => import("./features/api-public/routes/tournament.$id.casted"),
		middleware: publicApi,
	},
	"/api/tournament/:id/brackets/:bidx": {
		load: () =>
			import("./features/api-public/routes/tournament.$id.brackets.$bidx"),
		middleware: publicApi,
	},
	"/api/tournament/:id/brackets/:bidx/standings": {
		load: () =>
			import(
				"./features/api-public/routes/tournament.$id.brackets.$bidx.standings"
			),
		middleware: publicApi,
	},
	"/api/tournament-match/:id": {
		load: () => import("./features/api-public/routes/tournament-match.$id"),
		middleware: publicApi,
	},
	"/api/org/:id": {
		load: () => import("./features/api-public/routes/org.$id"),
		middleware: publicApi,
	},
	"/api/team/:id": {
		load: () => import("./features/api-public/routes/team.$id"),
		middleware: publicApi,
	},
	"/api/tournament/:id/seeds": {
		load: () => import("./features/api-public/routes/tournament.$id.seeds"),
		middleware: publicApi,
	},
	"/api/tournament/:id/starting-brackets": {
		load: () =>
			import("./features/api-public/routes/tournament.$id.starting-brackets"),
		middleware: publicApi,
	},
	"/api/tournament/:id/streams": {
		load: () => import("./features/api-public/routes/tournament.$id.streams"),
		middleware: publicApi,
	},
	"/api/tournament/:id/teams/upsert": {
		load: () =>
			import("./features/api-public/routes/tournament.$id.teams.upsert"),
		middleware: publicApi,
	},
	"/api/tournament/:id/teams/:teamId/add-member": {
		load: () =>
			import(
				"./features/api-public/routes/tournament.$id.teams.$teamId.add-member"
			),
		middleware: publicApi,
	},
	"/api/tournament/:id/teams/:teamId/remove-member": {
		load: () =>
			import(
				"./features/api-public/routes/tournament.$id.teams.$teamId.remove-member"
			),
		middleware: publicApi,
	},
	"/api/tournament/:id/teams/:teamId/update-member-ign": {
		load: () =>
			import(
				"./features/api-public/routes/tournament.$id.teams.$teamId.update-member-ign"
			),
		middleware: publicApi,
	},
	"/short/:customUrl": {
		load: () => import("./features/user-page/routes/short.$customUrl"),
	},
	"/theme": { load: () => import("./features/theme/routes/theme") },
	"/auth": { load: () => import("./features/auth/routes/auth") },
	"/auth/callback": {
		load: () => import("./features/auth/routes/auth.callback"),
	},
	"/auth/refresh": {
		load: () => import("./features/auth/routes/auth.refresh"),
	},
	"/auth/create-link": {
		load: () => import("./features/auth/routes/auth.create-link"),
	},
	"/auth/login": { load: () => import("./features/auth/routes/auth.login") },
	"/auth/logout": { load: () => import("./features/auth/routes/auth.logout") },
	"/auth/impersonate": {
		load: () => import("./features/auth/routes/auth.impersonate"),
	},
	"/auth/impersonate/stop": {
		load: () => import("./features/auth/routes/auth.impersonate.stop"),
	},
	"/discord/linked-role": {
		load: () => import("./features/discord/routes/discord.linked-role"),
	},
	"/discord/oauth-callback": {
		load: () => import("./features/discord/routes/discord.oauth-callback"),
	},
	// dev tools, served in development only
	"/dev/identity": {
		load: () => import("./features/dev-tools/routes/dev.identity"),
	},
	"/dev/scenarios": {
		load: () => import("./features/dev-tools/routes/dev.scenarios"),
	},
	"/dev/requests": {
		load: () => import("./features/dev-tools/routes/dev.requests"),
	},
	"/dev/requests/:id": {
		load: () => import("./features/dev-tools/routes/dev.requests.$id"),
	},
	"/dev/log-in-as": {
		load: () => import("./features/dev-tools/routes/dev.log-in-as"),
	},
	"/dev/server": {
		load: () => import("./features/dev-tools/routes/dev.server"),
	},
	"/dev/notifications": {
		load: () => import("./features/dev-tools/routes/dev.notifications"),
	},
	"/dev/events": {
		load: () => import("./features/dev-tools/routes/dev.events"),
	},
	"/dev/server-console": {
		load: () => import("./features/dev-tools/routes/dev.server-console"),
	},
	"/dev/users": { load: () => import("./features/dev-tools/routes/dev.users") },
};

/**
 * The `middleware` of page routes (their own and their layouts'), by the page's full pattern. It wraps the
 * document render, the root loader included, e.g. `fixedLanguageMiddleware("en")` of the broadcast
 * overlays sets the document's language. The page's remote module passes the same middleware to its
 * loader and action.
 */
export const pageMiddleware: Record<string, () => Promise<unknown[]>> = {
	"/lfg": timezone,
	"/t/:customUrl/schedule": timezone,
	"/to/:id/register": timezone,
	"/u/:identifier": userPage,
	"/u/:identifier/admin": userPage,
	"/u/:identifier/art": userPage,
	"/u/:identifier/builds": userPage,
	"/u/:identifier/builds/new": userPage,
	"/u/:identifier/edit": userPage,
	"/u/:identifier/edit-widgets": userPage,
	"/u/:identifier/results": userPage,
	"/u/:identifier/results/highlights": userPage,
	"/u/:identifier/seasons": userPage,
	"/u/:identifier/seasons/stats": userPage,
	"/u/:identifier/vods": userPage,
	"/broadcast/program": englishOnly,
	"/to/:id/broadcast/:channel/design/canvas": englishOnly,
	"/to/:id/broadcast/:channel/program": englishOnly,
};

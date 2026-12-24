/**
 * The resource routes: route modules without a component (the public API, `/sse`, auth callbacks,
 * images, feeds…) by their path pattern. `resourceRoutesMiddleware` serves them, calling the handler the
 * module exports for the request's method (`GET`, `POST`…), inside the route's `middleware`.
 *
 * A new resource route gets an entry here and its pattern in `RESOURCE_PATTERNS` (or
 * `DEV_RESOURCE_PATTERNS`) of `routes.ts`, which makes in-app links to it load a document. The type
 * below fails the type check when the two lists disagree.
 */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import type { ResourceRouteModule } from "./modules/resource-routes/resource-route-handler.server";
import type { DEV_RESOURCE_PATTERNS, RESOURCE_PATTERNS } from "./routes";

/** A resource route's module and the middleware it runs inside, outermost first. */
interface ResourceRouteEntry {
	load: () => Promise<ResourceRouteModule>;
	middleware?: () => Promise<StartMiddleware[]>;
}

type ResourcePattern =
	| (typeof RESOURCE_PATTERNS)[number]
	| (typeof DEV_RESOURCE_PATTERNS)[number];

const publicApi = async () => [
	(await import("./features/api-public/api-cors-middleware.server"))
		.apiCorsMiddleware,
	(await import("./features/api-public/api-auth-middleware.server"))
		.apiAuthMiddleware,
];
const tournamentLanding = async () => [
	(await import("./features/tournament/tournament-landing-middleware.server"))
		.tournamentLandingMiddleware,
];
const timezone = async () => [
	(await import("./features/timezone/timezone-middleware.server"))
		.timezoneMiddleware,
];
const userPageRedirect = async () => [
	(await import("./features/user-page/user-page-middleware.server"))
		.userPageRedirectMiddleware,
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
	"/notifications/subscribe": {
		load: () =>
			import("./features/notifications/routes/notifications.subscribe"),
	},
	"/events.ics": {
		load: () => import("./features/calendar/routes/events.ics"),
	},
	"/calendar/venue-search": {
		load: () => import("./features/calendar/routes/calendar.venue-search"),
	},
	"/calendar.ics": {
		load: () => import("./features/calendar/routes/calendar.ics"),
	},
	"/to/:id/stations/display/stream": {
		load: () =>
			import(
				"./features/tournament-stations/routes/to.$id.stations.display.stream"
			),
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
};

/**
 * The `middleware` of page routes (their own and their layouts'), by the page's full pattern. It wraps the
 * document render, the root queries included, e.g. `fixedLanguageMiddleware("en")` of the broadcast
 * overlays sets the document's language.
 */
export const pageMiddleware: Record<string, () => Promise<unknown[]>> = {
	"/to/:id": tournamentLanding,
	"/to/:id/register": timezone,
	"/u/:identifier": userPageRedirect,
	"/u/:identifier/art": userPageRedirect,
	"/u/:identifier/edit": userPageRedirect,
	"/u/:identifier/edit-widgets": userPageRedirect,
	"/u/:identifier/seasons": userPageRedirect,
	"/u/:identifier/seasons/stats": userPageRedirect,
	"/u/:identifier/vods": userPageRedirect,
	"/u/:identifier/builds": userPageRedirect,
	"/u/:identifier/builds/new": userPageRedirect,
	"/u/:identifier/results": userPageRedirect,
	"/u/:identifier/results/highlights": userPageRedirect,
	"/u/:identifier/admin": userPageRedirect,
	"/broadcast/program": englishOnly,
	"/to/:id/broadcast/:channel/design/canvas": englishOnly,
	"/to/:id/broadcast/:channel/program": englishOnly,
};

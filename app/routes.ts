import {
	index,
	layout,
	prefix,
	type RouteConfig,
	route,
} from "@react-router/dev/routes";

const devOnlyRoutes =
	process.env.NODE_ENV === "development"
		? ([
				route(
					"/admin/generate-images",
					"features/admin/routes/generate-images.tsx",
				),
				route("/admin/og-images", "features/admin/routes/og-images.tsx"),
				route(
					"/admin/changelog-image",
					"features/changelog/routes/changelog-image.tsx",
				),
				route(
					"/comp-analyzer/all-ranges",
					"features/comp-analyzer/routes/comp-analyzer.all-ranges.tsx",
				),
				route(
					"/bracket-test",
					"features/bracket-test/routes/bracket-test.tsx",
					[index("features/bracket-test/routes/bracket-test.index.tsx")],
				),
				route(
					"/match-page-test",
					"features/match-page-test/routes/match-page-test.tsx",
				),
				route("/feed-sources", "features/feed/routes/feed-sources.tsx"),
				route(
					"/plans/map-tool",
					"features/map-planner/routes/plans.map-tool.tsx",
				),
				route(
					"/plans/map-gallery",
					"features/map-planner/routes/plans.map-gallery.tsx",
				),
				route(
					"/lobbies/weapon-roll-test",
					"features/lobbies/routes/lobbies.weapon-roll-test.tsx",
				),
				...prefix("/dev", [
					route("/identity", "features/dev-tools/routes/dev.identity.ts"),
					route("/scenarios", "features/dev-tools/routes/dev.scenarios.ts"),
					route("/requests", "features/dev-tools/routes/dev.requests.ts"),
					route(
						"/requests/:id",
						"features/dev-tools/routes/dev.requests.$id.ts",
					),
					route("/log-in-as", "features/dev-tools/routes/dev.log-in-as.ts"),
					route("/server", "features/dev-tools/routes/dev.server.ts"),
					route(
						"/notifications",
						"features/dev-tools/routes/dev.notifications.ts",
					),
					route("/events", "features/dev-tools/routes/dev.events.ts"),
					route(
						"/server-console",
						"features/dev-tools/routes/dev.server-console.ts",
					),
					route("/users", "features/dev-tools/routes/dev.users.ts"),
					route(
						"/errors/:kind",
						"features/dev-tools/routes/dev.errors.$kind.tsx",
					),
				]),
			] satisfies RouteConfig)
		: [];

export default [
	index("features/front-page/routes/index.tsx"),
	route("/patrons-list", "features/front-page/routes/patrons-list.ts"),
	route("/feed/:id", "features/feed/routes/feed.$id.tsx"),

	route("/health", "features/health/routes/health.ts"),

	route("/sidenav", "features/layout/routes/sidenav.ts"),

	route(
		"/avatar-accessory",
		"features/avatar-accessory/routes/avatar-accessory.ts",
	),
	route(
		"/avatar-accessory/download",
		"features/avatar-accessory/routes/avatar-accessory.download.ts",
	),

	route("/sse", "features/events/routes/sse.ts"),
	route(
		"/sse/:connectionId/topics",
		"features/events/routes/sse.$connectionId.topics.ts",
	),
	route(
		"/sse/:connectionId/presence",
		"features/presence/routes/sse.$connectionId.presence.ts",
	),
	route("/presence/activity", "features/presence/routes/presence.activity.ts"),
	route("/presence/choice", "features/presence/routes/presence.choice.ts"),

	route("/notifications", "features/notifications/routes/notifications.tsx"),
	route(
		"/notifications/seen",
		"features/notifications/routes/notifications.seen.ts",
	),
	route(
		"/notifications/subscribe",
		"features/notifications/routes/notifications.subscribe.ts",
	),

	route("/settings", "features/settings/routes/settings.tsx"),

	route("/friends", "features/friends/routes/friends.tsx"),

	route("/user-card/edit", "features/user-card/routes/user-card.edit.tsx"),

	route("/user-card/:id", "features/user-card/routes/user-card.$id.ts"),

	route(
		"/user-card/:id/friendship",
		"features/user-card/routes/user-card.$id.friendship.ts",
	),

	route(
		"/user-card/:id/note",
		"features/user-card/routes/user-card.$id.note.ts",
	),

	route("/user-report/:id", "features/user-report/routes/user-report.$id.ts"),

	route("/events", "features/calendar/routes/events.tsx"),
	route("/events.ics", "features/calendar/routes/events.ics.tsx"),

	route("/suspended", "features/ban/routes/suspended.tsx"),

	...prefix("/helpdesk", [
		index("features/helpdesk/routes/helpdesk.tsx"),
		route("new", "features/helpdesk/routes/helpdesk.new.tsx"),
		route(":id", "features/helpdesk/routes/helpdesk.$id.tsx"),
	]),

	route("/search", "features/search/routes/search.ts"),

	route("/u/:identifier", "features/user-page/routes/u.$identifier.tsx", [
		index("features/user-page/routes/u.$identifier.index.tsx"),
		route("art", "features/user-page/routes/u.$identifier.art.tsx"),
		route("edit", "features/user-page/routes/u.$identifier.edit.tsx"),
		route(
			"edit-widgets",
			"features/user-page/routes/u.$identifier.edit-widgets.tsx",
		),
		route(
			"seasons/summary-graphic",
			"features/user-page/routes/u.$identifier.seasons.summary-graphic.ts",
		),
		route("seasons", "features/user-page/routes/u.$identifier.seasons.tsx", [
			index("features/user-page/routes/u.$identifier.seasons.index.tsx"),
		]),
		route(
			"seasons/stats",
			"features/user-page/routes/u.$identifier.seasons.stats.tsx",
		),
		route("vods", "features/user-page/routes/u.$identifier.vods.tsx"),
		route("builds", "features/user-page/routes/u.$identifier.builds.tsx"),
		route(
			"builds/new",
			"features/user-page/routes/u.$identifier.builds.new.tsx",
		),
		route("results", "features/user-page/routes/u.$identifier.results.tsx"),
		route(
			"results/highlights",
			"features/user-page/routes/u.$identifier.results.highlights.tsx",
		),
		route("admin", "features/user-page/routes/u.$identifier.admin.tsx"),
	]),

	route("/badges", "features/badges/routes/badges.tsx", [
		route(":id", "features/badges/routes/badges.$id.tsx", [
			route("edit", "features/badges/routes/badges.$id.edit.tsx"),
		]),
	]),

	route(
		"/trophies/:id/wins/:userId",
		"features/trophies/routes/trophies.$id.wins.$userId.ts",
	),
	route(
		"/trophies/:id/model",
		"features/trophies/routes/trophies.$id.model.ts",
	),
	route(
		"/trophies/:id/tournaments",
		"features/trophies/routes/trophies.$id.tournaments.ts",
	),
	route(
		"/trophies/:id/placements/:userId",
		"features/trophies/routes/trophies.$id.placements.$userId.ts",
	),
	route(
		"/trophies/:id/backfill/:seriesId",
		"features/trophies/routes/trophies.$id.backfill.$seriesId.ts",
	),
	route("/trophies", "features/trophies/routes/trophies.tsx", [
		route(":id", "features/trophies/routes/trophies.$id.tsx"),
	]),
	route("/trophies/new", "features/trophies/routes/trophies.new.tsx"),

	...prefix("/calendar", [
		index("features/calendar/routes/calendar.tsx"),
		route("new", "features/calendar/routes/calendar.new.tsx"),
		route("venue-search", "features/calendar/routes/calendar.venue-search.ts"),
		route("lan-map", "features/calendar/routes/calendar.lan-map.tsx"),
		route(":id", "features/calendar/routes/calendar.$id.tsx"),
		route(
			":id/report-winners",
			"features/calendar/routes/calendar.$id.report-winners.tsx",
		),
	]),
	route("/calendar.ics", "features/calendar/routes/calendar.ics.tsx"),

	route("/maps", "features/map-list-generator/routes/maps.tsx"),

	route("/plans", "features/map-planner/routes/plans.tsx"),
	route("/map-notes", "features/map-notes/routes/map-notes.ts"),

	route("/analyzer", "features/build-analyzer/routes/analyzer.tsx"),

	route("/comp-analyzer", "features/comp-analyzer/routes/comp-analyzer.tsx"),

	route(
		"/object-damage-calculator",
		"features/object-damage-calculator/routes/object-damage-calculator.tsx",
	),

	route("/to/search", "features/tournament/routes/to.search.ts"),
	route(
		"/to/:id/stations/display",
		"features/tournament-stations/routes/to.$id.stations.display.tsx",
	),
	route(
		"/to/:id/stations/display/stream",
		"features/tournament-stations/routes/to.$id.stations.display.stream.ts",
	),
	route(
		"/to/:id/stream-queue",
		"features/tournament-stream-queue/routes/to.$id.stream-queue.ts",
	),
	route("/to/:id", "features/tournament/routes/to.$id.tsx", [
		layout("features/tournament/routes/to.$id.layout.tsx", [
			index("features/tournament/routes/to.$id.index.ts"),
			route("info", "features/tournament/routes/to.$id.info.tsx"),
			route("register", "features/tournament/routes/to.$id.register.tsx"),
			route("rules", "features/tournament/routes/to.$id.rules.tsx"),
			route("teams", "features/tournament/routes/to.$id.teams.tsx"),
			route("teams/:tid", "features/tournament/routes/to.$id.teams.$tid.tsx"),
			route("join", "features/tournament/routes/to.$id.join.tsx"),
			...prefix("helpdesk", [
				index("features/helpdesk/routes/to.$id.helpdesk.tsx"),
				route("new", "features/helpdesk/routes/to.$id.helpdesk.new.tsx"),
				route(":hid", "features/helpdesk/routes/to.$id.helpdesk.$hid.tsx"),
			]),
			route("admin", "features/tournament-admin/routes/to.$id.admin.tsx", [
				layout("features/tournament-admin/routes/to.$id.admin.index.tsx", [
					index("features/tournament-admin/routes/to.$id.admin._index.tsx"),
					route(
						"registration/:tid?",
						"features/tournament-admin/routes/to.$id.admin.registration.$tid.tsx",
					),
				]),
				route(
					"import-teams",
					"features/tournament-admin/routes/to.$id.admin.import-teams.ts",
				),
				route(
					"seeds",
					"features/tournament-admin/routes/to.$id.admin.seeds.tsx",
				),
				route(
					"staff",
					"features/tournament-admin/routes/to.$id.admin.staff.tsx",
				),
				route(
					"stream",
					"features/tournament-admin/routes/to.$id.admin.stream.tsx",
				),
				route(
					"brackets",
					"features/tournament-admin/routes/to.$id.admin.brackets.tsx",
				),
				route(
					"stations",
					"features/tournament-admin/routes/to.$id.admin.stations.tsx",
				),
				route(
					"board",
					"features/tournament-admin/routes/to.$id.admin.board.tsx",
				),
				route(
					"audit",
					"features/tournament-admin/routes/to.$id.admin.audit.tsx",
				),
			]),
			route("results", "features/tournament/routes/to.$id.results.tsx"),
			route(
				"teams/:tid/comps",
				"features/tournament/routes/to.$id.teams.$tid.comps.ts",
			),
			route("streams", "features/tournament/routes/to.$id.streams.tsx"),
			route("broadcast", "features/broadcast-cast/routes/to.$id.broadcast.tsx"),
			route(
				"broadcast/:channel",
				"features/broadcast-cast/routes/to.$id.broadcast.$channel.tsx",
			),
			route(
				"broadcast/:channel/design",
				"features/broadcast-cast/routes/to.$id.broadcast.$channel.design.tsx",
			),

			route("looking", "features/tournament-lfg/routes/to.$id.looking.tsx"),

			route("subs", "features/tournament-subs/routes/to.$id.subs.tsx"),

			route(
				"divisions",
				"features/tournament-bracket/routes/to.$id.divisions.tsx",
			),
			route(
				"brackets",
				"features/tournament-bracket/routes/to.$id.brackets.tsx",
				[
					route(
						"finalize",
						"features/tournament-bracket/routes/to.$id.brackets.finalize.tsx",
					),
				],
			),
			route("matches", "features/tournament-match/routes/to.$id.matches.tsx"),
			route(
				"matches/:mid",
				"features/tournament-match/routes/to.$id.matches.$mid.tsx",
			),
		]),
	]),

	route(
		"/to/:id/broadcast/:channel/stream",
		"features/broadcast-cast/routes/to.$id.broadcast.$channel.stream.ts",
	),
	route(
		"/to/:id/broadcast/:channel/program",
		"features/broadcast-cast/routes/to.$id.broadcast.$channel.program.tsx",
	),
	route(
		"/to/:id/broadcast/:channel/design/canvas",
		"features/broadcast-cast/routes/to.$id.broadcast.$channel.design.canvas.tsx",
	),
	route(
		"/to/:id/broadcast/:channel/signal",
		"features/broadcast/routes/to.$id.broadcast.$channel.signal.ts",
	),
	route(
		"/to/:id/broadcast/:channel/game",
		"features/broadcast-cast/routes/to.$id.broadcast.$channel.game.ts",
	),
	route(
		"/broadcast/program",
		"features/broadcast-cast/routes/broadcast.program.tsx",
	),
	route(
		"/broadcast/program/stream",
		"features/broadcast-cast/routes/broadcast.program.stream.ts",
	),
	route(
		"/broadcast/scanner",
		"features/broadcast-cast/routes/broadcast.scanner.ts",
	),

	route("/org/new", "features/tournament-organization/routes/org.new.tsx"),
	...prefix("/org/:slug", [
		index("features/tournament-organization/routes/org.$slug.tsx"),
		route("edit", "features/tournament-organization/routes/org.$slug.edit.tsx"),
		route(
			"stats",
			"features/tournament-organization/routes/org.$slug.stats.tsx",
		),
	]),

	route("/faq", "features/info/routes/faq.tsx"),
	route("/welcome", "features/info/routes/welcome.tsx"),
	route("/contributions", "features/info/routes/contributions.tsx"),

	route("/translate", "features/translate/routes/translate.tsx"),
	route(
		"/translate/:language",
		"features/translate/routes/translate.$language.tsx",
		[index("features/translate/routes/translate.$language.index.tsx")],
	),
	route("/support", "features/info/routes/support.tsx"),

	route("/t/new", "features/team/routes/t.new.tsx"),
	route("/t/:customUrl", "features/team/routes/t.$customUrl.tsx", [
		index("features/team/routes/t.$customUrl.index.tsx"),
		route("edit", "features/team/routes/t.$customUrl.edit.tsx"),
		route("roster", "features/team/routes/t.$customUrl.roster.tsx"),
		route("join", "features/team/routes/t.$customUrl.join.tsx"),
		route("results", "features/team/routes/t.$customUrl.results.tsx"),
		route("schedule", "features/availability/routes/t.$customUrl.schedule.tsx"),
	]),

	...prefix("/vods", [
		index("features/vods/routes/vods.tsx"),
		route("new", "features/vods/routes/vods.new.tsx"),
		route(":id", "features/vods/routes/vods.$id.tsx"),
	]),

	...prefix("/builds", [
		index("features/builds/routes/builds.tsx"),
		...prefix(":slug", [
			index("features/builds/routes/builds.$slug.tsx"),
			route("stats", "features/build-stats/routes/builds.$slug.stats.tsx"),
			route("popular", "features/build-stats/routes/builds.$slug.popular.tsx"),
		]),
	]),

	...prefix("/xsearch", [
		index("features/top-search/routes/xsearch.tsx"),
		route("/player/:id", "features/top-search/routes/xsearch.player.$id.tsx"),
	]),

	route("/leaderboards", "features/leaderboards/routes/leaderboards.tsx"),

	route("/links", "features/links/routes/links.tsx"),

	...prefix("/art", [
		index("features/art/routes/art.tsx"),
		route("new", "features/art/routes/art.new.tsx"),
		route("tags", "features/art/routes/art.tags.ts"),
	]),

	...prefix("/q", [
		index("features/sendouq/routes/q.tsx"),
		route("rules", "features/sendouq/routes/q.rules.tsx"),
		route("info", "features/sendouq/routes/q.info.tsx"),
		route("looking", "features/sendouq/routes/q.looking.tsx"),
		route("preparing", "features/sendouq/routes/q.preparing.tsx"),
		route("ready", "features/sendouq/routes/q.ready.tsx"),
		route("match/:id", "features/sendouq-match/routes/q.match.$id.tsx"),
		route("streams", "features/sendouq-streams/routes/q.streams.tsx"),
	]),

	route("/friends-for-adding", "features/sendouq/routes/friends-for-adding.ts"),

	route("/weapon-usage", "features/sendouq/routes/weapon-usage.ts"),

	route("/params/:slug", "features/params/routes/params.$slug.tsx"),

	route("/tiers", "features/sendouq/routes/tiers.tsx"),

	route(
		"/tier-list-maker",
		"features/tier-list-maker/routes/tier-list-maker.tsx",
	),

	...prefix("/lfg", [
		index("features/lfg/routes/lfg.tsx"),
		route("new", "features/lfg/routes/lfg.new.tsx"),
	]),

	...prefix("/lobbies", [
		index("features/lobbies/routes/lobbies.tsx"),
		route("new", "features/lobbies/routes/lobbies.new.tsx"),
		route(":id", "features/lobbies/routes/lobbies.$id.tsx"),
	]),

	...prefix("/scrims", [
		index("features/scrims/routes/scrims.tsx"),
		route("new", "features/scrims/routes/scrims.new.tsx"),
		route(":id", "features/scrims/routes/scrims.$id.tsx"),
	]),

	route("/associations", "features/associations/routes/associations.tsx", [
		route(
			"/associations/new",
			"features/associations/routes/associations.new.tsx",
		),
	]),

	route("/admin", "features/admin/routes/admin.tsx"),
	route("/admin/streams", "features/admin/routes/admin.streams.tsx"),
	route("/admin/voice", "features/voice/routes/admin.voice.tsx"),
	route("/api/chat/rooms", "features/chat/routes/api.chat.rooms.ts"),
	route("/api/chat/rooms/:id", "features/chat/routes/api.chat.rooms.$id.ts"),
	route(
		"/api/chat/rooms/:id/messages",
		"features/chat/routes/api.chat.rooms.$id.messages.ts",
	),
	route(
		"/api/chat/rooms/:id/read",
		"features/chat/routes/api.chat.rooms.$id.read.ts",
	),
	route(
		"/api/chat/rooms/:id/mentions/seen",
		"features/chat/routes/api.chat.rooms.$id.mentions.seen.ts",
	),
	route(
		"/api/chat/custom-images",
		"features/chat/routes/api.chat.custom-images.ts",
	),
	route("/link-embed/*", "features/chat/routes/link-embed.$.ts"),
	route("/api/voice/rooms/:id", "features/voice/routes/api.voice.rooms.$id.ts"),
	route("/api/voice/telemetry", "features/voice/routes/api.voice.telemetry.ts"),
	route("/api/voice/webhook", "features/voice/routes/api.voice.webhook.ts"),
	route("/api/layout", "features/layout/routes/api.layout.ts"),
	route(
		"/api/notifications",
		"features/notifications/routes/api.notifications.ts",
	),
	route("/api/status", "features/global-status/routes/api.status.ts"),
	route("/api", "features/api/routes/api.tsx"),

	...prefix("/a", [
		index("features/articles/routes/a.tsx"),
		route(":slug", "features/articles/routes/a.$slug.tsx"),
	]),

	route("/plus", "features/plus-suggestions/routes/plus.tsx", [
		route(
			"suggestions",
			"features/plus-suggestions/routes/plus.suggestions.tsx",
			[
				route(
					"/plus/suggestions/new",
					"features/plus-suggestions/routes/plus.suggestions.new.tsx",
				),
				route(
					"/plus/suggestions/comment/:tier/:userId",
					"features/plus-suggestions/routes/plus.suggestions.comment.$tier.$userId.tsx",
				),
			],
		),
		route("list", "features/plus-voting/routes/plus.list.ts"),
		route("voting", "features/plus-voting/routes/plus.voting.tsx"),
		route(
			"voting/results",
			"features/plus-voting/routes/plus.voting.results.tsx",
		),
	]),

	route("/end-season", "features/api-private/routes/end-season.ts"),
	route("/patrons", "features/api-private/routes/patrons.ts"),
	route("/progress-lobby", "features/api-private/routes/progress-lobby.ts"),
	route("/refresh-caches", "features/api-private/routes/refresh-caches.ts"),
	route("/run-routine", "features/api-private/routes/run-routine.ts"),
	route(
		"/set-plus-voting-active",
		"features/api-private/routes/set-plus-voting-active.ts",
	),

	route("/scanner", "features/scanner/routes/scanner.tsx"),
	route("/ingest", "features/scanner-ingest/routes/scanner-ingest.ts"),

	layout("features/api-public/routes/api.layout.tsx", [
		...prefix("/api", [
			route(
				"/user/:identifier",
				"features/api-public/routes/user.$identifier.ts",
			),
			route(
				"/user/:identifier/ids",
				"features/api-public/routes/user.$identifier.ids.ts",
			),
			route(
				"/user/:userId/active-match",
				"features/api-public/routes/user.$userId.active-match.ts",
			),
			route(
				"/calendar/:year/:week",
				"features/api-public/routes/calendar.$year.$week.ts",
			),
			route(
				"/sendouq/active-match/:userId",
				"features/api-public/routes/sendouq.active-match.$userId.ts",
			),
			route(
				"/sendouq/match/:matchId",
				"features/api-public/routes/sendouq.match.$matchId.ts",
			),
			route("/tournament/:id", "features/api-public/routes/tournament.$id.ts"),
			route(
				"/tournament/:id/matches",
				"features/api-public/routes/tournament.$id.matches.ts",
			),
			route(
				"/tournament/:id/teams",
				"features/api-public/routes/tournament.$id.teams.ts",
			),
			route(
				"/tournament/:id/players",
				"features/api-public/routes/tournament.$id.players.ts",
			),
			route(
				"/tournament/:id/casted",
				"features/api-public/routes/tournament.$id.casted.ts",
			),
			route(
				"/tournament/:id/brackets/:bidx",
				"features/api-public/routes/tournament.$id.brackets.$bidx.ts",
			),
			route(
				"/tournament/:id/brackets/:bidx/standings",
				"features/api-public/routes/tournament.$id.brackets.$bidx.standings.ts",
			),
			route(
				"/tournament-match/:id",
				"features/api-public/routes/tournament-match.$id.ts",
			),
			route("/org/:id", "features/api-public/routes/org.$id.ts"),
			route("/team/:id", "features/api-public/routes/team.$id.ts"),
			route(
				"/tournament/:id/seeds",
				"features/api-public/routes/tournament.$id.seeds.ts",
			),
			route(
				"/tournament/:id/starting-brackets",
				"features/api-public/routes/tournament.$id.starting-brackets.ts",
			),
			route(
				"/tournament/:id/streams",
				"features/api-public/routes/tournament.$id.streams.ts",
			),
			route(
				"/tournament/:id/teams/upsert",
				"features/api-public/routes/tournament.$id.teams.upsert.ts",
			),
			route(
				"/tournament/:id/teams/:teamId/add-member",
				"features/api-public/routes/tournament.$id.teams.$teamId.add-member.ts",
			),
			route(
				"/tournament/:id/teams/:teamId/remove-member",
				"features/api-public/routes/tournament.$id.teams.$teamId.remove-member.ts",
			),
			route(
				"/tournament/:id/teams/:teamId/update-member-ign",
				"features/api-public/routes/tournament.$id.teams.$teamId.update-member-ign.ts",
			),
		]),
	]),

	route("/short/:customUrl", "features/user-page/routes/short.$customUrl.ts"),

	route("/theme", "features/theme/routes/theme.ts"),

	...prefix("/auth", [
		index("features/auth/routes/auth.ts"),
		route("callback", "features/auth/routes/auth.callback.ts"),
		route("refresh", "features/auth/routes/auth.refresh.ts"),
		route("create-link", "features/auth/routes/auth.create-link.ts"),
		route("login", "features/auth/routes/auth.login.ts"),
		route("logout", "features/auth/routes/auth.logout.ts"),
		route("impersonate", "features/auth/routes/auth.impersonate.ts"),
		route("impersonate/stop", "features/auth/routes/auth.impersonate.stop.ts"),
	]),

	...prefix("/discord", [
		route("linked-role", "features/discord/routes/discord.linked-role.ts"),
		route(
			"oauth-callback",
			"features/discord/routes/discord.oauth-callback.ts",
		),
	]),
	...devOnlyRoutes,

	route("*", "modules/redirects/routes/$.ts"),
] satisfies RouteConfig;

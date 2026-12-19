import { lazy, lazyModule } from "solid-js";
import { adminSearchParams } from "./features/admin/admin-search-params";
import * as remote_features_admin_routes_admin from "./features/admin/routes/admin.remote";
import * as remote_features_admin_routes_admin_streams from "./features/admin/routes/admin.streams.remote";
import * as remote_features_api_routes_api from "./features/api/routes/api.remote";
import { artSearchParams } from "./features/art/art-search-params";
import * as remote_features_art_routes_art_new from "./features/art/routes/art.new.remote";
import * as remote_features_art_routes_art from "./features/art/routes/art.remote";
import * as articleQueries from "./features/articles/api/article-queries";
import * as remote_features_associations_routes_associations_new from "./features/associations/routes/associations.new.remote";
import * as remote_features_associations_routes_associations from "./features/associations/routes/associations.remote";
import * as scheduleQueries from "./features/availability/api/schedule-queries";
import * as remote_features_availability_routes_t__customUrl_schedule from "./features/availability/routes/t.$customUrl.schedule.remote";
import * as remote_features_badges_routes_badges__id_edit from "./features/badges/routes/badges.$id.edit.remote";
import * as remote_features_badges_routes_badges__id from "./features/badges/routes/badges.$id.remote";
import * as remote_features_badges_routes_badges from "./features/badges/routes/badges.remote";
import * as remote_features_ban_routes_suspended from "./features/ban/routes/suspended.remote";
import { broadcastProgramSearchParams } from "./features/broadcast/broadcast-search-params";
import * as remote_features_broadcast_cast_routes_broadcast_program from "./features/broadcast-cast/routes/broadcast.program.remote";
import * as remote_features_broadcast_cast_routes_to__id_broadcast__channel_design from "./features/broadcast-cast/routes/to.$id.broadcast.$channel.design.remote";
import * as remote_features_broadcast_cast_routes_to__id_broadcast__channel_program from "./features/broadcast-cast/routes/to.$id.broadcast.$channel.program.remote";
import * as remote_features_broadcast_cast_routes_to__id_broadcast__channel from "./features/broadcast-cast/routes/to.$id.broadcast.$channel.remote";
import * as remote_features_broadcast_cast_routes_to__id_broadcast from "./features/broadcast-cast/routes/to.$id.broadcast.remote";
import * as remote_features_build_analyzer_routes_analyzer from "./features/build-analyzer/routes/analyzer.remote";
import * as buildStatsQueries from "./features/build-stats/api/build-stats-queries";
import { buildStatsSearchParams } from "./features/build-stats/build-stats-search-params";
import * as buildQueries from "./features/builds/api/build-queries";
import { buildsSearchParams } from "./features/builds/builds-search-params";
import * as calendarEventQueries from "./features/calendar/api/calendar-event-queries";
import * as calendarQueries from "./features/calendar/api/calendar-queries";
import * as eventsQueries from "./features/calendar/api/events-queries";
import {
	calendarNewSearchParams,
	calendarSearchParams,
} from "./features/calendar/calendar-search-params";
import * as remote_features_changelog_routes_changelog_image from "./features/changelog/routes/changelog-image.remote";
import * as remote_features_dev_tools_routes_dev_errors__kind from "./features/dev-tools/routes/dev.errors.$kind.remote";
import { feedSearchParams } from "./features/feed/feed-search-params";
import * as remote_features_feed_routes_feed__id from "./features/feed/routes/feed.$id.remote";
import { friendsSearchParams } from "./features/friends/friends-search-params";
import * as remote_features_friends_routes_friends from "./features/friends/routes/friends.remote";
import * as remote_features_front_page_routes_index from "./features/front-page/routes/index.remote";
import { helpdeskInboxSearchParams } from "./features/helpdesk/helpdesk-search-params";
import * as remote_features_helpdesk_routes_helpdesk__id from "./features/helpdesk/routes/helpdesk.$id.remote";
import * as remote_features_helpdesk_routes_helpdesk_new from "./features/helpdesk/routes/helpdesk.new.remote";
import * as remote_features_helpdesk_routes_helpdesk from "./features/helpdesk/routes/helpdesk.remote";
import * as remote_features_helpdesk_routes_to__id_helpdesk__hid from "./features/helpdesk/routes/to.$id.helpdesk.$hid.remote";
import * as remote_features_helpdesk_routes_to__id_helpdesk_new from "./features/helpdesk/routes/to.$id.helpdesk.new.remote";
import * as remote_features_helpdesk_routes_to__id_helpdesk from "./features/helpdesk/routes/to.$id.helpdesk.remote";
import * as remote_features_leaderboards_routes_leaderboards from "./features/leaderboards/routes/leaderboards.remote";
import * as remote_features_lfg_routes_lfg_new from "./features/lfg/routes/lfg.new.remote";
import * as remote_features_lfg_routes_lfg from "./features/lfg/routes/lfg.remote";
import * as lobbyQueries from "./features/lobbies/api/lobby-queries";
import {
	lobbySearchParams,
	newLobbySearchParams,
} from "./features/lobbies/lobbies-search-params";
import * as remote_features_map_planner_routes_plans_map_gallery from "./features/map-planner/routes/plans.map-gallery.remote";
import * as remote_features_map_planner_routes_plans_map_tool from "./features/map-planner/routes/plans.map-tool.remote";
import * as remote_features_map_planner_routes_plans from "./features/map-planner/routes/plans.remote";
import * as remote_features_notifications_routes_notifications from "./features/notifications/routes/notifications.remote";
import * as remote_features_object_damage_calculator_routes_object_damage_calculator from "./features/object-damage-calculator/routes/object-damage-calculator.remote";
import * as remote_features_params_routes_params__slug from "./features/params/routes/params.$slug.remote";
import { plusSuggestionsSearchParams } from "./features/plus-suggestions/plus-suggestions-search-params";
import * as remote_features_plus_suggestions_routes_plus_suggestions_comment__tier__userId from "./features/plus-suggestions/routes/plus.suggestions.comment.$tier.$userId.remote";
import * as remote_features_plus_suggestions_routes_plus_suggestions_new from "./features/plus-suggestions/routes/plus.suggestions.new.remote";
import * as remote_features_plus_suggestions_routes_plus_suggestions from "./features/plus-suggestions/routes/plus.suggestions.remote";
import * as remote_features_plus_voting_routes_plus_voting from "./features/plus-voting/routes/plus.voting.remote";
import * as remote_features_plus_voting_routes_plus_voting_results from "./features/plus-voting/routes/plus.voting.results.remote";
import * as scrimMatchQueries from "./features/scrims/api/scrim-match-queries";
import * as scrimPostQueries from "./features/scrims/api/scrim-post-queries";
import { scrimsFiltersSearchParams } from "./features/scrims/scrims-search-params";
import * as sendouqQueries from "./features/sendouq/api/q-queries";
import {
	qLookingSearchParams,
	qSearchParams,
} from "./features/sendouq/q-search-params";
import * as sendouqMatchQueries from "./features/sendouq-match/api/q-match-queries";
import * as remote_features_sendouq_streams_routes_q_streams from "./features/sendouq-streams/routes/q.streams.remote";
import * as remote_features_settings_routes_settings from "./features/settings/routes/settings.remote";
import * as remote_features_team_routes_t__customUrl_edit from "./features/team/routes/t.$customUrl.edit.remote";
import * as remote_features_team_routes_t__customUrl_index from "./features/team/routes/t.$customUrl.index.remote";
import * as remote_features_team_routes_t__customUrl_join from "./features/team/routes/t.$customUrl.join.remote";
import * as remote_features_team_routes_t__customUrl from "./features/team/routes/t.$customUrl.remote";
import * as remote_features_team_routes_t__customUrl_results from "./features/team/routes/t.$customUrl.results.remote";
import * as remote_features_team_routes_t__customUrl_roster from "./features/team/routes/t.$customUrl.roster.remote";
import * as remote_features_team_routes_t_new from "./features/team/routes/t.new.remote";
import * as remote_features_top_search_routes_xsearch_player__id from "./features/top-search/routes/xsearch.player.$id.remote";
import * as remote_features_top_search_routes_xsearch from "./features/top-search/routes/xsearch.remote";
import * as tournamentQueries from "./features/tournament/api/tournament-queries";
import {
	tournamentJoinSearchParams,
	tournamentTeamsSearchParams,
} from "./features/tournament/tournament-search-params";
import * as remote_features_tournament_admin_routes_to__id_admin__index from "./features/tournament-admin/routes/to.$id.admin._index.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_audit from "./features/tournament-admin/routes/to.$id.admin.audit.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_board from "./features/tournament-admin/routes/to.$id.admin.board.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_brackets from "./features/tournament-admin/routes/to.$id.admin.brackets.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_registration__tid from "./features/tournament-admin/routes/to.$id.admin.registration.$tid.remote";
import * as remote_features_tournament_admin_routes_to__id_admin from "./features/tournament-admin/routes/to.$id.admin.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_seeds from "./features/tournament-admin/routes/to.$id.admin.seeds.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_staff from "./features/tournament-admin/routes/to.$id.admin.staff.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_stations from "./features/tournament-admin/routes/to.$id.admin.stations.remote";
import * as remote_features_tournament_admin_routes_to__id_admin_stream from "./features/tournament-admin/routes/to.$id.admin.stream.remote";
import * as tournamentBracketQueries from "./features/tournament-bracket/api/tournament-bracket-queries";
import { tournamentBracketsSearchParams } from "./features/tournament-bracket/tournament-bracket-search-params";
import * as remote_features_tournament_lfg_routes_to__id_looking from "./features/tournament-lfg/routes/to.$id.looking.remote";
import * as tournamentMatchQueries from "./features/tournament-match/api/tournament-match-queries";
import { tournamentMatchesSearchParams } from "./features/tournament-match/tournament-matches-search-params";
import * as remote_features_tournament_organization_routes_org__slug_edit from "./features/tournament-organization/routes/org.$slug.edit.remote";
import * as remote_features_tournament_organization_routes_org__slug from "./features/tournament-organization/routes/org.$slug.remote";
import * as remote_features_tournament_organization_routes_org__slug_stats from "./features/tournament-organization/routes/org.$slug.stats.remote";
import * as remote_features_tournament_organization_routes_org_new from "./features/tournament-organization/routes/org.new.remote";
import * as remote_features_tournament_stations_routes_to__id_stations_display from "./features/tournament-stations/routes/to.$id.stations.display.remote";
import * as remote_features_translate_routes_translate__language_index from "./features/translate/routes/translate.$language.index.remote";
import * as remote_features_translate_routes_translate__language from "./features/translate/routes/translate.$language.remote";
import * as remote_features_translate_routes_translate from "./features/translate/routes/translate.remote";
import { translateLanguageSearchParams } from "./features/translate/translate-search-params";
import * as remote_features_trophies_routes_trophies__id from "./features/trophies/routes/trophies.$id.remote";
import * as remote_features_trophies_routes_trophies_new from "./features/trophies/routes/trophies.new.remote";
import * as remote_features_trophies_routes_trophies from "./features/trophies/routes/trophies.remote";
import * as remote_features_user_card_routes_user_card_edit from "./features/user-card/routes/user-card.edit.remote";
import * as userBuildQueries from "./features/user-page/api/user-build-queries";
import * as remote_features_user_page_routes_u__identifier_admin from "./features/user-page/routes/u.$identifier.admin.remote";
import * as remote_features_user_page_routes_u__identifier_art from "./features/user-page/routes/u.$identifier.art.remote";
import * as remote_features_user_page_routes_u__identifier_edit from "./features/user-page/routes/u.$identifier.edit.remote";
import * as remote_features_user_page_routes_u__identifier_edit_widgets from "./features/user-page/routes/u.$identifier.edit-widgets.remote";
import * as remote_features_user_page_routes_u__identifier_index from "./features/user-page/routes/u.$identifier.index.remote";
import * as remote_features_user_page_routes_u__identifier from "./features/user-page/routes/u.$identifier.remote";
import * as remote_features_user_page_routes_u__identifier_results_highlights from "./features/user-page/routes/u.$identifier.results.highlights.remote";
import * as remote_features_user_page_routes_u__identifier_results from "./features/user-page/routes/u.$identifier.results.remote";
import * as remote_features_user_page_routes_u__identifier_seasons_index from "./features/user-page/routes/u.$identifier.seasons.index.remote";
import * as remote_features_user_page_routes_u__identifier_seasons from "./features/user-page/routes/u.$identifier.seasons.remote";
import * as remote_features_user_page_routes_u__identifier_seasons_stats from "./features/user-page/routes/u.$identifier.seasons.stats.remote";
import * as remote_features_user_page_routes_u__identifier_vods from "./features/user-page/routes/u.$identifier.vods.remote";
import {
	userBuildsListSearchParams,
	userBuildsNewSearchParams,
	userSeasonResultsSearchParams,
	userSeasonsSearchParams,
	userSeasonsStatsSearchParams,
} from "./features/user-page/user-page-search-params";
import * as remote_features_vods_routes_vods__id from "./features/vods/routes/vods.$id.remote";
import * as remote_features_vods_routes_vods_new from "./features/vods/routes/vods.new.remote";
import * as remote_features_vods_routes_vods from "./features/vods/routes/vods.remote";
import * as remote_features_voice_routes_admin_voice from "./features/voice/routes/admin.voice.remote";
import { notFound, page, searchKeys } from "./glue/route-table";

const devOnly = import.meta.env.DEV;

// xxx: migrate to file based routing
// xxx: search all is probably off

export const routes = [
	page({
		id: "features/front-page/routes/index",
		path: "/",
		pattern: "/",
		module: lazyModule(() => import("./features/front-page/routes/index.tsx")),
		component: lazy(() => import("./features/front-page/routes/index.tsx")),
		remote: remote_features_front_page_routes_index,
		search: searchKeys(feedSearchParams),
		index: true,
	}),
	page({
		id: "features/feed/routes/feed.$id",
		path: "/feed/:id",
		pattern: "/feed/:id",
		module: lazyModule(() => import("./features/feed/routes/feed.$id.tsx")),
		component: lazy(() => import("./features/feed/routes/feed.$id.tsx")),
		remote: remote_features_feed_routes_feed__id,
		search: searchKeys(feedSearchParams),
	}),
	page({
		id: "features/notifications/routes/notifications",
		path: "/notifications",
		pattern: "/notifications",
		module: lazyModule(
			() => import("./features/notifications/routes/notifications.tsx"),
		),
		component: lazy(
			() => import("./features/notifications/routes/notifications.tsx"),
		),
		remote: remote_features_notifications_routes_notifications,
		search: "all",
	}),
	page({
		id: "features/settings/routes/settings",
		path: "/settings",
		pattern: "/settings",
		module: lazyModule(() => import("./features/settings/routes/settings.tsx")),
		component: lazy(() => import("./features/settings/routes/settings.tsx")),
		remote: remote_features_settings_routes_settings,
		search: "all",
	}),
	page({
		id: "features/friends/routes/friends",
		path: "/friends",
		pattern: "/friends",
		module: lazyModule(() => import("./features/friends/routes/friends.tsx")),
		component: lazy(() => import("./features/friends/routes/friends.tsx")),
		remote: remote_features_friends_routes_friends,
		search: searchKeys(friendsSearchParams),
	}),
	page({
		id: "features/user-card/routes/user-card.edit",
		path: "/user-card/edit",
		pattern: "/user-card/edit",
		module: lazyModule(
			() => import("./features/user-card/routes/user-card.edit.tsx"),
		),
		component: lazy(
			() => import("./features/user-card/routes/user-card.edit.tsx"),
		),
		remote: remote_features_user_card_routes_user_card_edit,
		search: "all",
	}),
	page({
		id: "features/calendar/routes/events",
		path: "/events",
		pattern: "/events",
		module: lazyModule(() => import("./features/calendar/routes/events.tsx")),
		component: lazy(() => import("./features/calendar/routes/events.tsx")),
		preload: () => {
			void eventsQueries.userEvents();
			void eventsQueries.calendarFeedToken();
			void scheduleQueries.mySchedule();
		},
	}),
	page({
		id: "features/ban/routes/suspended",
		path: "/suspended",
		pattern: "/suspended",
		module: lazyModule(() => import("./features/ban/routes/suspended.tsx")),
		component: lazy(() => import("./features/ban/routes/suspended.tsx")),
		remote: remote_features_ban_routes_suspended,
		search: "all",
	}),
	page({
		id: "features/helpdesk/routes/helpdesk",
		path: "/helpdesk",
		pattern: "/helpdesk",
		module: lazyModule(() => import("./features/helpdesk/routes/helpdesk.tsx")),
		component: lazy(() => import("./features/helpdesk/routes/helpdesk.tsx")),
		remote: remote_features_helpdesk_routes_helpdesk,
		search: "none",
		index: true,
	}),
	page({
		id: "features/helpdesk/routes/helpdesk.new",
		path: "/helpdesk/new",
		pattern: "/helpdesk/new",
		module: lazyModule(
			() => import("./features/helpdesk/routes/helpdesk.new.tsx"),
		),
		component: lazy(
			() => import("./features/helpdesk/routes/helpdesk.new.tsx"),
		),
		remote: remote_features_helpdesk_routes_helpdesk_new,
		search: "none",
	}),
	page({
		id: "features/helpdesk/routes/helpdesk.$id",
		path: "/helpdesk/:id",
		pattern: "/helpdesk/:id",
		module: lazyModule(
			() => import("./features/helpdesk/routes/helpdesk.$id.tsx"),
		),
		component: lazy(
			() => import("./features/helpdesk/routes/helpdesk.$id.tsx"),
		),
		remote: remote_features_helpdesk_routes_helpdesk__id,
		search: "none",
	}),
	page({
		id: "features/user-page/routes/u.$identifier",
		path: "/u/:identifier",
		pattern: "/u/:identifier",
		module: lazyModule(
			() => import("./features/user-page/routes/u.$identifier.tsx"),
		),
		component: lazy(
			() => import("./features/user-page/routes/u.$identifier.tsx"),
		),
		remote: remote_features_user_page_routes_u__identifier,
		search: "none",
		children: [
			page({
				id: "features/user-page/routes/u.$identifier.index",
				path: "/",
				pattern: "/u/:identifier",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.index.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.index.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_index,
				search: "all",
				index: true,
			}),
			page({
				id: "features/user-page/routes/u.$identifier.art",
				path: "/art",
				pattern: "/u/:identifier/art",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.art.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.art.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_art,
				search: "all",
			}),
			page({
				id: "features/user-page/routes/u.$identifier.edit",
				path: "/edit",
				pattern: "/u/:identifier/edit",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.edit.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.edit.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_edit,
				search: "all",
			}),
			page({
				id: "features/user-page/routes/u.$identifier.edit-widgets",
				path: "/edit-widgets",
				pattern: "/u/:identifier/edit-widgets",
				module: lazyModule(
					() =>
						import(
							"./features/user-page/routes/u.$identifier.edit-widgets.tsx"
						),
				),
				component: lazy(
					() =>
						import(
							"./features/user-page/routes/u.$identifier.edit-widgets.tsx"
						),
				),
				remote: remote_features_user_page_routes_u__identifier_edit_widgets,
				search: "all",
			}),
			page({
				id: "features/user-page/routes/u.$identifier.seasons",
				path: "/seasons",
				pattern: "/u/:identifier/seasons",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.seasons.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.seasons.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_seasons,
				search: searchKeys(userSeasonsSearchParams),
				children: [
					page({
						id: "features/user-page/routes/u.$identifier.seasons.index",
						path: "/",
						pattern: "/u/:identifier/seasons",
						module: lazyModule(
							() =>
								import(
									"./features/user-page/routes/u.$identifier.seasons.index.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/user-page/routes/u.$identifier.seasons.index.tsx"
								),
						),
						remote:
							remote_features_user_page_routes_u__identifier_seasons_index,
						search: searchKeys(userSeasonResultsSearchParams),
						index: true,
					}),
				],
			}),
			page({
				id: "features/user-page/routes/u.$identifier.seasons.stats",
				path: "/seasons/stats",
				pattern: "/u/:identifier/seasons/stats",
				module: lazyModule(
					() =>
						import(
							"./features/user-page/routes/u.$identifier.seasons.stats.tsx"
						),
				),
				component: lazy(
					() =>
						import(
							"./features/user-page/routes/u.$identifier.seasons.stats.tsx"
						),
				),
				remote: remote_features_user_page_routes_u__identifier_seasons_stats,
				search: searchKeys(userSeasonsStatsSearchParams),
			}),
			page({
				id: "features/user-page/routes/u.$identifier.vods",
				path: "/vods",
				pattern: "/u/:identifier/vods",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.vods.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.vods.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_vods,
				search: "all",
			}),
			page({
				id: "features/user-page/routes/u.$identifier.builds",
				path: "/builds",
				pattern: "/u/:identifier/builds",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.builds.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.builds.tsx"),
				),
				preload: ({ params, location }) => {
					void userBuildQueries.userBuilds(
						params.identifier as string,
						userBuildsListSearchParams.parse(
							new URLSearchParams(location.search),
						),
					);
				},
			}),
			page({
				id: "features/user-page/routes/u.$identifier.builds.new",
				path: "/builds/new",
				pattern: "/u/:identifier/builds/new",
				module: lazyModule(
					() =>
						import("./features/user-page/routes/u.$identifier.builds.new.tsx"),
				),
				component: lazy(
					() =>
						import("./features/user-page/routes/u.$identifier.builds.new.tsx"),
				),
				preload: ({ location }) => {
					void userBuildQueries.buildForm(
						userBuildsNewSearchParams.parse(
							new URLSearchParams(location.search),
						),
					);
				},
			}),
			page({
				id: "features/user-page/routes/u.$identifier.results",
				path: "/results",
				pattern: "/u/:identifier/results",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.results.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.results.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_results,
				search: "all",
			}),
			page({
				id: "features/user-page/routes/u.$identifier.results.highlights",
				path: "/results/highlights",
				pattern: "/u/:identifier/results/highlights",
				module: lazyModule(
					() =>
						import(
							"./features/user-page/routes/u.$identifier.results.highlights.tsx"
						),
				),
				component: lazy(
					() =>
						import(
							"./features/user-page/routes/u.$identifier.results.highlights.tsx"
						),
				),
				remote:
					remote_features_user_page_routes_u__identifier_results_highlights,
				search: "all",
			}),
			page({
				id: "features/user-page/routes/u.$identifier.admin",
				path: "/admin",
				pattern: "/u/:identifier/admin",
				module: lazyModule(
					() => import("./features/user-page/routes/u.$identifier.admin.tsx"),
				),
				component: lazy(
					() => import("./features/user-page/routes/u.$identifier.admin.tsx"),
				),
				remote: remote_features_user_page_routes_u__identifier_admin,
				search: "all",
			}),
		],
	}),
	page({
		id: "features/badges/routes/badges",
		path: "/badges",
		pattern: "/badges",
		module: lazyModule(() => import("./features/badges/routes/badges.tsx")),
		component: lazy(() => import("./features/badges/routes/badges.tsx")),
		remote: remote_features_badges_routes_badges,
		search: "all",
		children: [
			page({
				id: "features/badges/routes/badges.$id",
				path: "/:id",
				pattern: "/badges/:id",
				module: lazyModule(
					() => import("./features/badges/routes/badges.$id.tsx"),
				),
				component: lazy(
					() => import("./features/badges/routes/badges.$id.tsx"),
				),
				remote: remote_features_badges_routes_badges__id,
				search: "all",
				children: [
					page({
						id: "features/badges/routes/badges.$id.edit",
						path: "/edit",
						pattern: "/badges/:id/edit",
						module: lazyModule(
							() => import("./features/badges/routes/badges.$id.edit.tsx"),
						),
						component: lazy(
							() => import("./features/badges/routes/badges.$id.edit.tsx"),
						),
						remote: remote_features_badges_routes_badges__id_edit,
						search: "all",
					}),
					{ path: "/" },
				],
			}),
			{ path: "/" },
		],
	}),
	page({
		id: "features/trophies/routes/trophies",
		path: "/trophies",
		pattern: "/trophies",
		module: lazyModule(() => import("./features/trophies/routes/trophies.tsx")),
		component: lazy(() => import("./features/trophies/routes/trophies.tsx")),
		remote: remote_features_trophies_routes_trophies,
		search: "all",
		children: [
			page({
				id: "features/trophies/routes/trophies.$id",
				path: "/:id",
				pattern: "/trophies/:id",
				module: lazyModule(
					() => import("./features/trophies/routes/trophies.$id.tsx"),
				),
				component: lazy(
					() => import("./features/trophies/routes/trophies.$id.tsx"),
				),
				remote: remote_features_trophies_routes_trophies__id,
				search: "all",
			}),
			{ path: "/" },
		],
	}),
	page({
		id: "features/trophies/routes/trophies.new",
		path: "/trophies/new",
		pattern: "/trophies/new",
		module: lazyModule(
			() => import("./features/trophies/routes/trophies.new.tsx"),
		),
		component: lazy(
			() => import("./features/trophies/routes/trophies.new.tsx"),
		),
		remote: remote_features_trophies_routes_trophies_new,
		search: "all",
	}),
	page({
		id: "features/calendar/routes/calendar",
		path: "/calendar",
		pattern: "/calendar",
		module: lazyModule(() => import("./features/calendar/routes/calendar.tsx")),
		component: lazy(() => import("./features/calendar/routes/calendar.tsx")),
		preload: ({ location }) => {
			void calendarQueries.calendarWeek(
				calendarSearchParams.parse(new URLSearchParams(location.search)),
			);
		},
		index: true,
	}),
	page({
		id: "features/calendar/routes/calendar.new",
		path: "/calendar/new",
		pattern: "/calendar/new",
		module: lazyModule(
			() => import("./features/calendar/routes/calendar.new.tsx"),
		),
		component: lazy(
			() => import("./features/calendar/routes/calendar.new.tsx"),
		),
		preload: ({ location }) => {
			void calendarEventQueries.eventForm(
				calendarNewSearchParams.parse(new URLSearchParams(location.search)),
			);
		},
	}),
	page({
		id: "features/calendar/routes/calendar.lan-map",
		path: "/calendar/lan-map",
		pattern: "/calendar/lan-map",
		module: lazyModule(
			() => import("./features/calendar/routes/calendar.lan-map.tsx"),
		),
		component: lazy(
			() => import("./features/calendar/routes/calendar.lan-map.tsx"),
		),
		preload: () => {
			void calendarQueries.lanMap();
		},
	}),
	page({
		id: "features/calendar/routes/calendar.$id",
		path: "/calendar/:id",
		pattern: "/calendar/:id",
		module: lazyModule(
			() => import("./features/calendar/routes/calendar.$id.tsx"),
		),
		component: lazy(
			() => import("./features/calendar/routes/calendar.$id.tsx"),
		),
		preload: ({ params }) => {
			void calendarEventQueries.calendarEvent(params.id as string);
		},
	}),
	page({
		id: "features/calendar/routes/calendar.$id.report-winners",
		path: "/calendar/:id/report-winners",
		pattern: "/calendar/:id/report-winners",
		module: lazyModule(
			() =>
				import("./features/calendar/routes/calendar.$id.report-winners.tsx"),
		),
		component: lazy(
			() =>
				import("./features/calendar/routes/calendar.$id.report-winners.tsx"),
		),
		preload: ({ params }) => {
			void calendarEventQueries.eventResultsForm(params.id as string);
		},
	}),
	page({
		id: "features/map-list-generator/routes/maps",
		path: "/maps",
		pattern: "/maps",
		module: lazyModule(
			() => import("./features/map-list-generator/routes/maps.tsx"),
		),
		component: lazy(
			() => import("./features/map-list-generator/routes/maps.tsx"),
		),
		search: "all",
	}),
	page({
		id: "features/map-planner/routes/plans",
		path: "/plans",
		pattern: "/plans",
		module: lazyModule(() => import("./features/map-planner/routes/plans.tsx")),
		component: lazy(() => import("./features/map-planner/routes/plans.tsx")),
		remote: remote_features_map_planner_routes_plans,
		search: "all",
	}),
	page({
		id: "features/build-analyzer/routes/analyzer",
		path: "/analyzer",
		pattern: "/analyzer",
		module: lazyModule(
			() => import("./features/build-analyzer/routes/analyzer.tsx"),
		),
		component: lazy(
			() => import("./features/build-analyzer/routes/analyzer.tsx"),
		),
		remote: remote_features_build_analyzer_routes_analyzer,
		search: "none",
	}),
	page({
		id: "features/comp-analyzer/routes/comp-analyzer",
		path: "/comp-analyzer",
		pattern: "/comp-analyzer",
		module: lazyModule(
			() => import("./features/comp-analyzer/routes/comp-analyzer.tsx"),
		),
		component: lazy(
			() => import("./features/comp-analyzer/routes/comp-analyzer.tsx"),
		),
		search: "none",
	}),
	page({
		id: "features/object-damage-calculator/routes/object-damage-calculator",
		path: "/object-damage-calculator",
		pattern: "/object-damage-calculator",
		module: lazyModule(
			() =>
				import(
					"./features/object-damage-calculator/routes/object-damage-calculator.tsx"
				),
		),
		component: lazy(
			() =>
				import(
					"./features/object-damage-calculator/routes/object-damage-calculator.tsx"
				),
		),
		remote:
			remote_features_object_damage_calculator_routes_object_damage_calculator,
		search: "none",
	}),
	page({
		id: "features/tournament-stations/routes/to.$id.stations.display",
		path: "/to/:id/stations/display",
		pattern: "/to/:id/stations/display",
		module: lazyModule(
			() =>
				import(
					"./features/tournament-stations/routes/to.$id.stations.display.tsx"
				),
		),
		component: lazy(
			() =>
				import(
					"./features/tournament-stations/routes/to.$id.stations.display.tsx"
				),
		),
		remote: remote_features_tournament_stations_routes_to__id_stations_display,
		search: "all",
	}),
	page({
		id: "features/tournament/routes/to.$id",
		path: "/to/:id",
		pattern: "/to/:id",
		module: lazyModule(() => import("./features/tournament/routes/to.$id.tsx")),
		component: lazy(() => import("./features/tournament/routes/to.$id.tsx")),
		preload: ({ params }) => {
			for (const read of [
				tournamentQueries.tournamentLayout,
				tournamentQueries.tournamentBracketsState,
			]) {
				void read(params.id as string);
			}
		},
		children: [
			page({
				id: "features/tournament/routes/to.$id.layout",
				pattern: "/to/:id",
				module: lazyModule(
					() => import("./features/tournament/routes/to.$id.layout.tsx"),
				),
				component: lazy(
					() => import("./features/tournament/routes/to.$id.layout.tsx"),
				),
				children: [
					page({
						id: "features/tournament/routes/to.$id.index",
						path: "/",
						pattern: "/to/:id",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.index.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.index.tsx"),
						),
						preload: ({ params }) =>
							void tournamentQueries.tournamentLanding(params.id as string),
						index: true,
					}),
					page({
						id: "features/tournament/routes/to.$id.info",
						path: "/info",
						pattern: "/to/:id/info",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.info.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.info.tsx"),
						),
						preload: ({ params }) =>
							void tournamentQueries.tournamentInfo(params.id as string),
					}),
					page({
						id: "features/tournament/routes/to.$id.register",
						path: "/register",
						pattern: "/to/:id/register",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.register.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.register.tsx"),
						),
						preload: ({ params }) =>
							void tournamentQueries.tournamentRegistration(
								params.id as string,
							),
					}),
					page({
						id: "features/tournament/routes/to.$id.rules",
						path: "/rules",
						pattern: "/to/:id/rules",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.rules.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.rules.tsx"),
						),
						preload: ({ params }) =>
							void tournamentQueries.tournamentRules(params.id as string),
					}),
					page({
						id: "features/tournament/routes/to.$id.teams",
						path: "/teams",
						pattern: "/to/:id/teams",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.teams.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.teams.tsx"),
						),
						preload: ({ params, location }) => {
							void tournamentQueries.tournamentTeamList(
								params.id as string,
								tournamentTeamsSearchParams.parse(
									new URLSearchParams(location.search),
								).page,
							);
						},
					}),
					page({
						id: "features/tournament/routes/to.$id.teams.$tid",
						path: "/teams/:tid",
						pattern: "/to/:id/teams/:tid",
						module: lazyModule(
							() =>
								import("./features/tournament/routes/to.$id.teams.$tid.tsx"),
						),
						component: lazy(
							() =>
								import("./features/tournament/routes/to.$id.teams.$tid.tsx"),
						),
						preload: ({ params }) => {
							void tournamentQueries.tournamentTeamPage(
								params.id as string,
								params.tid as string,
							);
						},
					}),
					page({
						id: "features/tournament/routes/to.$id.join",
						path: "/join",
						pattern: "/to/:id/join",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.join.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.join.tsx"),
						),
						preload: ({ location }) => {
							void tournamentQueries.tournamentJoinTeam(
								tournamentJoinSearchParams.parse(
									new URLSearchParams(location.search),
								).code,
							);
						},
					}),
					page({
						id: "features/helpdesk/routes/to.$id.helpdesk",
						path: "/helpdesk",
						pattern: "/to/:id/helpdesk",
						module: lazyModule(
							() => import("./features/helpdesk/routes/to.$id.helpdesk.tsx"),
						),
						component: lazy(
							() => import("./features/helpdesk/routes/to.$id.helpdesk.tsx"),
						),
						remote: remote_features_helpdesk_routes_to__id_helpdesk,
						search: searchKeys(helpdeskInboxSearchParams),
						index: true,
					}),
					page({
						id: "features/helpdesk/routes/to.$id.helpdesk.new",
						path: "/helpdesk/new",
						pattern: "/to/:id/helpdesk/new",
						module: lazyModule(
							() =>
								import("./features/helpdesk/routes/to.$id.helpdesk.new.tsx"),
						),
						component: lazy(
							() =>
								import("./features/helpdesk/routes/to.$id.helpdesk.new.tsx"),
						),
						remote: remote_features_helpdesk_routes_to__id_helpdesk_new,
						search: "none",
					}),
					page({
						id: "features/helpdesk/routes/to.$id.helpdesk.$hid",
						path: "/helpdesk/:hid",
						pattern: "/to/:id/helpdesk/:hid",
						module: lazyModule(
							() =>
								import("./features/helpdesk/routes/to.$id.helpdesk.$hid.tsx"),
						),
						component: lazy(
							() =>
								import("./features/helpdesk/routes/to.$id.helpdesk.$hid.tsx"),
						),
						remote: remote_features_helpdesk_routes_to__id_helpdesk__hid,
						search: "none",
					}),
					page({
						id: "features/tournament-admin/routes/to.$id.admin",
						path: "/admin",
						pattern: "/to/:id/admin",
						module: lazyModule(
							() =>
								import("./features/tournament-admin/routes/to.$id.admin.tsx"),
						),
						component: lazy(
							() =>
								import("./features/tournament-admin/routes/to.$id.admin.tsx"),
						),
						remote: remote_features_tournament_admin_routes_to__id_admin,
						search: "all",
						children: [
							page({
								id: "features/tournament-admin/routes/to.$id.admin.index",
								pattern: "/to/:id/admin",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.index.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.index.tsx"
										),
								),
								search: "all",
								children: [
									page({
										id: "features/tournament-admin/routes/to.$id.admin._index",
										path: "/",
										pattern: "/to/:id/admin",
										module: lazyModule(
											() =>
												import(
													"./features/tournament-admin/routes/to.$id.admin._index.tsx"
												),
										),
										component: lazy(
											() =>
												import(
													"./features/tournament-admin/routes/to.$id.admin._index.tsx"
												),
										),
										remote:
											remote_features_tournament_admin_routes_to__id_admin__index,
										search: "all",
										index: true,
									}),
									page({
										id: "features/tournament-admin/routes/to.$id.admin.registration.$tid",
										path: "/registration/:tid?",
										pattern: "/to/:id/admin/registration/:tid?",
										module: lazyModule(
											() =>
												import(
													"./features/tournament-admin/routes/to.$id.admin.registration.$tid.tsx"
												),
										),
										component: lazy(
											() =>
												import(
													"./features/tournament-admin/routes/to.$id.admin.registration.$tid.tsx"
												),
										),
										remote:
											remote_features_tournament_admin_routes_to__id_admin_registration__tid,
										search: "all",
									}),
								],
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.seeds",
								path: "/seeds",
								pattern: "/to/:id/admin/seeds",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.seeds.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.seeds.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_seeds,
								search: "all",
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.staff",
								path: "/staff",
								pattern: "/to/:id/admin/staff",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.staff.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.staff.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_staff,
								search: "all",
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.stream",
								path: "/stream",
								pattern: "/to/:id/admin/stream",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.stream.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.stream.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_stream,
								search: "all",
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.brackets",
								path: "/brackets",
								pattern: "/to/:id/admin/brackets",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.brackets.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.brackets.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_brackets,
								search: "all",
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.stations",
								path: "/stations",
								pattern: "/to/:id/admin/stations",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.stations.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.stations.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_stations,
								search: "all",
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.board",
								path: "/board",
								pattern: "/to/:id/admin/board",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.board.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.board.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_board,
								search: "all",
							}),
							page({
								id: "features/tournament-admin/routes/to.$id.admin.audit",
								path: "/audit",
								pattern: "/to/:id/admin/audit",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.audit.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-admin/routes/to.$id.admin.audit.tsx"
										),
								),
								remote:
									remote_features_tournament_admin_routes_to__id_admin_audit,
								search: "all",
							}),
							{ path: "/" },
						],
					}),
					page({
						id: "features/tournament/routes/to.$id.results",
						path: "/results",
						pattern: "/to/:id/results",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.results.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.results.tsx"),
						),
						preload: ({ params }) =>
							void tournamentQueries.tournamentResults(params.id as string),
					}),
					page({
						id: "features/tournament/routes/to.$id.streams",
						path: "/streams",
						pattern: "/to/:id/streams",
						module: lazyModule(
							() => import("./features/tournament/routes/to.$id.streams.tsx"),
						),
						component: lazy(
							() => import("./features/tournament/routes/to.$id.streams.tsx"),
						),
						preload: ({ params }) =>
							void tournamentQueries.tournamentStreams(params.id as string),
					}),
					page({
						id: "features/broadcast-cast/routes/to.$id.broadcast",
						path: "/broadcast",
						pattern: "/to/:id/broadcast",
						module: lazyModule(
							() =>
								import("./features/broadcast-cast/routes/to.$id.broadcast.tsx"),
						),
						component: lazy(
							() =>
								import("./features/broadcast-cast/routes/to.$id.broadcast.tsx"),
						),
						remote: remote_features_broadcast_cast_routes_to__id_broadcast,
						search: "all",
					}),
					page({
						id: "features/broadcast-cast/routes/to.$id.broadcast.$channel",
						path: "/broadcast/:channel",
						pattern: "/to/:id/broadcast/:channel",
						module: lazyModule(
							() =>
								import(
									"./features/broadcast-cast/routes/to.$id.broadcast.$channel.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/broadcast-cast/routes/to.$id.broadcast.$channel.tsx"
								),
						),
						remote:
							remote_features_broadcast_cast_routes_to__id_broadcast__channel,
						search: "all",
					}),
					page({
						id: "features/broadcast-cast/routes/to.$id.broadcast.$channel.design",
						path: "/broadcast/:channel/design",
						pattern: "/to/:id/broadcast/:channel/design",
						module: lazyModule(
							() =>
								import(
									"./features/broadcast-cast/routes/to.$id.broadcast.$channel.design.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/broadcast-cast/routes/to.$id.broadcast.$channel.design.tsx"
								),
						),
						remote:
							remote_features_broadcast_cast_routes_to__id_broadcast__channel_design,
						search: "all",
					}),
					page({
						id: "features/tournament-lfg/routes/to.$id.looking",
						path: "/looking",
						pattern: "/to/:id/looking",
						module: lazyModule(
							() =>
								import("./features/tournament-lfg/routes/to.$id.looking.tsx"),
						),
						component: lazy(
							() =>
								import("./features/tournament-lfg/routes/to.$id.looking.tsx"),
						),
						remote: remote_features_tournament_lfg_routes_to__id_looking,
						search: "all",
					}),
					page({
						id: "features/tournament-bracket/routes/to.$id.divisions",
						path: "/divisions",
						pattern: "/to/:id/divisions",
						module: lazyModule(
							() =>
								import(
									"./features/tournament-bracket/routes/to.$id.divisions.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/tournament-bracket/routes/to.$id.divisions.tsx"
								),
						),
						search: "all",
					}),
					page({
						id: "features/tournament-bracket/routes/to.$id.brackets",
						path: "/brackets",
						pattern: "/to/:id/brackets",
						module: lazyModule(
							() =>
								import(
									"./features/tournament-bracket/routes/to.$id.brackets.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/tournament-bracket/routes/to.$id.brackets.tsx"
								),
						),
						preload: ({ params, location }) =>
							void tournamentBracketQueries.tournamentBracket(
								params.id as string,
								tournamentBracketsSearchParams.parse(
									new URLSearchParams(location.search),
								),
							),
						children: [
							page({
								id: "features/tournament-bracket/routes/to.$id.brackets.finalize",
								path: "/finalize",
								pattern: "/to/:id/brackets/finalize",
								module: lazyModule(
									() =>
										import(
											"./features/tournament-bracket/routes/to.$id.brackets.finalize.tsx"
										),
								),
								component: lazy(
									() =>
										import(
											"./features/tournament-bracket/routes/to.$id.brackets.finalize.tsx"
										),
								),
								preload: ({ params }) =>
									void tournamentBracketQueries.tournamentFinalize(
										params.id as string,
									),
							}),
							{ path: "/" },
						],
					}),
					page({
						id: "features/tournament-match/routes/to.$id.matches",
						path: "/matches",
						pattern: "/to/:id/matches",
						module: lazyModule(
							() =>
								import("./features/tournament-match/routes/to.$id.matches.tsx"),
						),
						component: lazy(
							() =>
								import("./features/tournament-match/routes/to.$id.matches.tsx"),
						),
						preload: ({ params, location }) =>
							void tournamentMatchQueries.tournamentMatches(
								params.id as string,
								tournamentMatchesSearchParams.parse(
									new URLSearchParams(location.search),
								).division,
							),
					}),
					page({
						id: "features/tournament-match/routes/to.$id.matches.$mid",
						path: "/matches/:mid",
						pattern: "/to/:id/matches/:mid",
						module: lazyModule(
							() =>
								import(
									"./features/tournament-match/routes/to.$id.matches.$mid.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/tournament-match/routes/to.$id.matches.$mid.tsx"
								),
						),
						preload: ({ params }) => {
							void tournamentMatchQueries.tournamentMatch(
								params.id as string,
								params.mid as string,
							);
							void tournamentMatchQueries.tournamentMatchReportedWeapons(
								params.id as string,
								params.mid as string,
							);
						},
						chatRooms: (params) =>
							tournamentMatchQueries.tournamentMatchChatRooms(
								params.id,
								params.mid,
							),
					}),
				],
			}),
		],
	}),
	page({
		id: "features/broadcast-cast/routes/to.$id.broadcast.$channel.program",
		path: "/to/:id/broadcast/:channel/program",
		pattern: "/to/:id/broadcast/:channel/program",
		module: lazyModule(
			() =>
				import(
					"./features/broadcast-cast/routes/to.$id.broadcast.$channel.program.tsx"
				),
		),
		component: lazy(
			() =>
				import(
					"./features/broadcast-cast/routes/to.$id.broadcast.$channel.program.tsx"
				),
		),
		remote:
			remote_features_broadcast_cast_routes_to__id_broadcast__channel_program,
		search: "none",
		errorBoundary: true,
	}),
	page({
		id: "features/broadcast-cast/routes/to.$id.broadcast.$channel.design.canvas",
		path: "/to/:id/broadcast/:channel/design/canvas",
		pattern: "/to/:id/broadcast/:channel/design/canvas",
		module: lazyModule(
			() =>
				import(
					"./features/broadcast-cast/routes/to.$id.broadcast.$channel.design.canvas.tsx"
				),
		),
		component: lazy(
			() =>
				import(
					"./features/broadcast-cast/routes/to.$id.broadcast.$channel.design.canvas.tsx"
				),
		),
		search: "all",
		errorBoundary: true,
	}),
	page({
		id: "features/broadcast-cast/routes/broadcast.program",
		path: "/broadcast/program",
		pattern: "/broadcast/program",
		module: lazyModule(
			() => import("./features/broadcast-cast/routes/broadcast.program.tsx"),
		),
		component: lazy(
			() => import("./features/broadcast-cast/routes/broadcast.program.tsx"),
		),
		remote: remote_features_broadcast_cast_routes_broadcast_program,
		search: searchKeys(broadcastProgramSearchParams),
		errorBoundary: true,
	}),
	page({
		id: "features/tournament-organization/routes/org.new",
		path: "/org/new",
		pattern: "/org/new",
		module: lazyModule(
			() => import("./features/tournament-organization/routes/org.new.tsx"),
		),
		component: lazy(
			() => import("./features/tournament-organization/routes/org.new.tsx"),
		),
		remote: remote_features_tournament_organization_routes_org_new,
		search: "all",
	}),
	page({
		id: "features/tournament-organization/routes/org.$slug",
		path: "/org/:slug",
		pattern: "/org/:slug",
		module: lazyModule(
			() => import("./features/tournament-organization/routes/org.$slug.tsx"),
		),
		component: lazy(
			() => import("./features/tournament-organization/routes/org.$slug.tsx"),
		),
		remote: remote_features_tournament_organization_routes_org__slug,
		search: "all",
		index: true,
	}),
	page({
		id: "features/tournament-organization/routes/org.$slug.edit",
		path: "/org/:slug/edit",
		pattern: "/org/:slug/edit",
		module: lazyModule(
			() =>
				import("./features/tournament-organization/routes/org.$slug.edit.tsx"),
		),
		component: lazy(
			() =>
				import("./features/tournament-organization/routes/org.$slug.edit.tsx"),
		),
		remote: remote_features_tournament_organization_routes_org__slug_edit,
		search: "all",
	}),
	page({
		id: "features/tournament-organization/routes/org.$slug.stats",
		path: "/org/:slug/stats",
		pattern: "/org/:slug/stats",
		module: lazyModule(
			() =>
				import("./features/tournament-organization/routes/org.$slug.stats.tsx"),
		),
		component: lazy(
			() =>
				import("./features/tournament-organization/routes/org.$slug.stats.tsx"),
		),
		remote: remote_features_tournament_organization_routes_org__slug_stats,
		search: "all",
	}),
	page({
		id: "features/info/routes/faq",
		path: "/faq",
		pattern: "/faq",
		module: lazyModule(() => import("./features/info/routes/faq.tsx")),
		component: lazy(() => import("./features/info/routes/faq.tsx")),
		search: "all",
	}),
	page({
		id: "features/info/routes/welcome",
		path: "/welcome",
		pattern: "/welcome",
		module: lazyModule(() => import("./features/info/routes/welcome.tsx")),
		component: lazy(() => import("./features/info/routes/welcome.tsx")),
		search: "all",
	}),
	page({
		id: "features/info/routes/contributions",
		path: "/contributions",
		pattern: "/contributions",
		module: lazyModule(
			() => import("./features/info/routes/contributions.tsx"),
		),
		component: lazy(() => import("./features/info/routes/contributions.tsx")),
		search: "all",
	}),
	page({
		id: "features/translate/routes/translate",
		path: "/translate",
		pattern: "/translate",
		module: lazyModule(
			() => import("./features/translate/routes/translate.tsx"),
		),
		component: lazy(() => import("./features/translate/routes/translate.tsx")),
		remote: remote_features_translate_routes_translate,
		search: "all",
	}),
	page({
		id: "features/translate/routes/translate.$language",
		path: "/translate/:language",
		pattern: "/translate/:language",
		module: lazyModule(
			() => import("./features/translate/routes/translate.$language.tsx"),
		),
		component: lazy(
			() => import("./features/translate/routes/translate.$language.tsx"),
		),
		remote: remote_features_translate_routes_translate__language,
		search: "none",
		children: [
			page({
				id: "features/translate/routes/translate.$language.index",
				path: "/",
				pattern: "/translate/:language",
				module: lazyModule(
					() =>
						import("./features/translate/routes/translate.$language.index.tsx"),
				),
				component: lazy(
					() =>
						import("./features/translate/routes/translate.$language.index.tsx"),
				),
				remote: remote_features_translate_routes_translate__language_index,
				search: searchKeys(translateLanguageSearchParams),
				index: true,
			}),
		],
	}),
	page({
		id: "features/info/routes/support",
		path: "/support",
		pattern: "/support",
		module: lazyModule(() => import("./features/info/routes/support.tsx")),
		component: lazy(() => import("./features/info/routes/support.tsx")),
		search: "all",
	}),
	page({
		id: "features/team/routes/t.new",
		path: "/t/new",
		pattern: "/t/new",
		module: lazyModule(() => import("./features/team/routes/t.new.tsx")),
		component: lazy(() => import("./features/team/routes/t.new.tsx")),
		remote: remote_features_team_routes_t_new,
		search: "all",
	}),
	page({
		id: "features/team/routes/t.$customUrl",
		path: "/t/:customUrl",
		pattern: "/t/:customUrl",
		module: lazyModule(() => import("./features/team/routes/t.$customUrl.tsx")),
		component: lazy(() => import("./features/team/routes/t.$customUrl.tsx")),
		remote: remote_features_team_routes_t__customUrl,
		search: "all",
		children: [
			page({
				id: "features/team/routes/t.$customUrl.index",
				path: "/",
				pattern: "/t/:customUrl",
				module: lazyModule(
					() => import("./features/team/routes/t.$customUrl.index.tsx"),
				),
				component: lazy(
					() => import("./features/team/routes/t.$customUrl.index.tsx"),
				),
				remote: remote_features_team_routes_t__customUrl_index,
				search: "all",
				index: true,
			}),
			page({
				id: "features/team/routes/t.$customUrl.edit",
				path: "/edit",
				pattern: "/t/:customUrl/edit",
				module: lazyModule(
					() => import("./features/team/routes/t.$customUrl.edit.tsx"),
				),
				component: lazy(
					() => import("./features/team/routes/t.$customUrl.edit.tsx"),
				),
				remote: remote_features_team_routes_t__customUrl_edit,
				search: "all",
			}),
			page({
				id: "features/team/routes/t.$customUrl.roster",
				path: "/roster",
				pattern: "/t/:customUrl/roster",
				module: lazyModule(
					() => import("./features/team/routes/t.$customUrl.roster.tsx"),
				),
				component: lazy(
					() => import("./features/team/routes/t.$customUrl.roster.tsx"),
				),
				remote: remote_features_team_routes_t__customUrl_roster,
				search: "all",
			}),
			page({
				id: "features/team/routes/t.$customUrl.join",
				path: "/join",
				pattern: "/t/:customUrl/join",
				module: lazyModule(
					() => import("./features/team/routes/t.$customUrl.join.tsx"),
				),
				component: lazy(
					() => import("./features/team/routes/t.$customUrl.join.tsx"),
				),
				remote: remote_features_team_routes_t__customUrl_join,
				search: "all",
			}),
			page({
				id: "features/team/routes/t.$customUrl.results",
				path: "/results",
				pattern: "/t/:customUrl/results",
				module: lazyModule(
					() => import("./features/team/routes/t.$customUrl.results.tsx"),
				),
				component: lazy(
					() => import("./features/team/routes/t.$customUrl.results.tsx"),
				),
				remote: remote_features_team_routes_t__customUrl_results,
				search: "all",
			}),
			page({
				id: "features/availability/routes/t.$customUrl.schedule",
				path: "/schedule",
				pattern: "/t/:customUrl/schedule",
				module: lazyModule(
					() =>
						import("./features/availability/routes/t.$customUrl.schedule.tsx"),
				),
				component: lazy(
					() =>
						import("./features/availability/routes/t.$customUrl.schedule.tsx"),
				),
				remote: remote_features_availability_routes_t__customUrl_schedule,
				search: "all",
			}),
		],
	}),
	page({
		id: "features/vods/routes/vods",
		path: "/vods",
		pattern: "/vods",
		module: lazyModule(() => import("./features/vods/routes/vods.tsx")),
		component: lazy(() => import("./features/vods/routes/vods.tsx")),
		remote: remote_features_vods_routes_vods,
		search: "all",
		index: true,
	}),
	page({
		id: "features/vods/routes/vods.new",
		path: "/vods/new",
		pattern: "/vods/new",
		module: lazyModule(() => import("./features/vods/routes/vods.new.tsx")),
		component: lazy(() => import("./features/vods/routes/vods.new.tsx")),
		remote: remote_features_vods_routes_vods_new,
		search: "all",
	}),
	page({
		id: "features/vods/routes/vods.$id",
		path: "/vods/:id",
		pattern: "/vods/:id",
		module: lazyModule(() => import("./features/vods/routes/vods.$id.tsx")),
		component: lazy(() => import("./features/vods/routes/vods.$id.tsx")),
		remote: remote_features_vods_routes_vods__id,
		search: "all",
	}),
	page({
		id: "features/builds/routes/builds",
		path: "/builds",
		pattern: "/builds",
		module: lazyModule(() => import("./features/builds/routes/builds.tsx")),
		component: lazy(() => import("./features/builds/routes/builds.tsx")),
		preload: () => {
			void buildQueries.weaponsWithBuildCount();
			void buildQueries.viewerWeaponPool();
		},
		index: true,
	}),
	page({
		id: "features/builds/routes/builds.$slug",
		path: "/builds/:slug",
		pattern: "/builds/:slug",
		module: lazyModule(
			() => import("./features/builds/routes/builds.$slug.tsx"),
		),
		component: lazy(() => import("./features/builds/routes/builds.$slug.tsx")),
		preload: ({ params, location }) => {
			void buildQueries.weaponsWithBuildCount();
			void buildQueries.weaponBuilds(
				params.slug as string,
				buildsSearchParams.parse(new URLSearchParams(location.search)),
			);
		},
		index: true,
	}),
	page({
		id: "features/build-stats/routes/builds.$slug.stats",
		path: "/builds/:slug/stats",
		pattern: "/builds/:slug/stats",
		module: lazyModule(
			() => import("./features/build-stats/routes/builds.$slug.stats.tsx"),
		),
		component: lazy(
			() => import("./features/build-stats/routes/builds.$slug.stats.tsx"),
		),
		preload: ({ params, location }) => {
			void buildQueries.weaponsWithBuildCount();
			void buildStatsQueries.weaponAbilityStats(
				params.slug as string,
				buildStatsSearchParams.parse(new URLSearchParams(location.search)).date,
			);
		},
	}),
	page({
		id: "features/build-stats/routes/builds.$slug.popular",
		path: "/builds/:slug/popular",
		pattern: "/builds/:slug/popular",
		module: lazyModule(
			() => import("./features/build-stats/routes/builds.$slug.popular.tsx"),
		),
		component: lazy(
			() => import("./features/build-stats/routes/builds.$slug.popular.tsx"),
		),
		preload: ({ params, location }) => {
			void buildQueries.weaponsWithBuildCount();
			void buildStatsQueries.weaponPopularBuilds(
				params.slug as string,
				buildStatsSearchParams.parse(new URLSearchParams(location.search)).date,
			);
		},
	}),
	page({
		id: "features/top-search/routes/xsearch",
		path: "/xsearch",
		pattern: "/xsearch",
		module: lazyModule(
			() => import("./features/top-search/routes/xsearch.tsx"),
		),
		component: lazy(() => import("./features/top-search/routes/xsearch.tsx")),
		remote: remote_features_top_search_routes_xsearch,
		search: "all",
		index: true,
	}),
	page({
		id: "features/top-search/routes/xsearch.player.$id",
		path: "/xsearch/player/:id",
		pattern: "/xsearch/player/:id",
		module: lazyModule(
			() => import("./features/top-search/routes/xsearch.player.$id.tsx"),
		),
		component: lazy(
			() => import("./features/top-search/routes/xsearch.player.$id.tsx"),
		),
		remote: remote_features_top_search_routes_xsearch_player__id,
		search: "all",
	}),
	page({
		id: "features/leaderboards/routes/leaderboards",
		path: "/leaderboards",
		pattern: "/leaderboards",
		module: lazyModule(
			() => import("./features/leaderboards/routes/leaderboards.tsx"),
		),
		component: lazy(
			() => import("./features/leaderboards/routes/leaderboards.tsx"),
		),
		remote: remote_features_leaderboards_routes_leaderboards,
		search: "all",
	}),
	page({
		id: "features/links/routes/links",
		path: "/links",
		pattern: "/links",
		module: lazyModule(() => import("./features/links/routes/links.tsx")),
		component: lazy(() => import("./features/links/routes/links.tsx")),
		search: "all",
	}),
	page({
		id: "features/art/routes/art",
		path: "/art",
		pattern: "/art",
		module: lazyModule(() => import("./features/art/routes/art.tsx")),
		component: lazy(() => import("./features/art/routes/art.tsx")),
		remote: remote_features_art_routes_art,
		search: searchKeys(artSearchParams),
		index: true,
	}),
	page({
		id: "features/art/routes/art.new",
		path: "/art/new",
		pattern: "/art/new",
		module: lazyModule(() => import("./features/art/routes/art.new.tsx")),
		component: lazy(() => import("./features/art/routes/art.new.tsx")),
		remote: remote_features_art_routes_art_new,
		search: "all",
	}),
	page({
		id: "features/sendouq/routes/q",
		path: "/q",
		pattern: "/q",
		module: lazyModule(() => import("./features/sendouq/routes/q.tsx")),
		component: lazy(() => import("./features/sendouq/routes/q.tsx")),
		preload: ({ location }) => {
			const { join } = qSearchParams.parse(
				new URLSearchParams(location.search),
			);
			void sendouqQueries.sqFrontPage(join);
		},
		index: true,
	}),
	page({
		id: "features/sendouq/routes/q.rules",
		path: "/q/rules",
		pattern: "/q/rules",
		module: lazyModule(() => import("./features/sendouq/routes/q.rules.tsx")),
		component: lazy(() => import("./features/sendouq/routes/q.rules.tsx")),
		search: "all",
	}),
	page({
		id: "features/sendouq/routes/q.info",
		path: "/q/info",
		pattern: "/q/info",
		module: lazyModule(() => import("./features/sendouq/routes/q.info.tsx")),
		component: lazy(() => import("./features/sendouq/routes/q.info.tsx")),
		search: "all",
	}),
	page({
		id: "features/sendouq/routes/q.looking",
		path: "/q/looking",
		pattern: "/q/looking",
		module: lazyModule(() => import("./features/sendouq/routes/q.looking.tsx")),
		component: lazy(() => import("./features/sendouq/routes/q.looking.tsx")),
		preload: ({ location }) => {
			const { preview } = qLookingSearchParams.parse(
				new URLSearchParams(location.search),
			);
			void sendouqQueries.sqLooking(preview);
		},
		chatRooms: () => sendouqQueries.sqLookingChatRooms(),
	}),
	page({
		id: "features/sendouq/routes/q.preparing",
		path: "/q/preparing",
		pattern: "/q/preparing",
		module: lazyModule(
			() => import("./features/sendouq/routes/q.preparing.tsx"),
		),
		component: lazy(() => import("./features/sendouq/routes/q.preparing.tsx")),
		preload: () => {
			void sendouqQueries.sqPreparing();
		},
	}),
	page({
		id: "features/sendouq/routes/q.ready",
		path: "/q/ready",
		pattern: "/q/ready",
		module: lazyModule(() => import("./features/sendouq/routes/q.ready.tsx")),
		component: lazy(() => import("./features/sendouq/routes/q.ready.tsx")),
		preload: () => {
			void sendouqQueries.sqReadyCheck();
		},
	}),
	page({
		id: "features/sendouq-match/routes/q.match.$id",
		path: "/q/match/:id",
		pattern: "/q/match/:id",
		module: lazyModule(
			() => import("./features/sendouq-match/routes/q.match.$id.tsx"),
		),
		component: lazy(
			() => import("./features/sendouq-match/routes/q.match.$id.tsx"),
		),
		preload: ({ params }) => {
			void sendouqMatchQueries.sqMatch(params.id as string);
			void sendouqMatchQueries.sqMatchReportedWeapons(params.id as string);
		},
		chatRooms: (params) => sendouqMatchQueries.sqMatchChatRooms(params.id),
	}),
	page({
		id: "features/sendouq-streams/routes/q.streams",
		path: "/q/streams",
		pattern: "/q/streams",
		module: lazyModule(
			() => import("./features/sendouq-streams/routes/q.streams.tsx"),
		),
		component: lazy(
			() => import("./features/sendouq-streams/routes/q.streams.tsx"),
		),
		remote: remote_features_sendouq_streams_routes_q_streams,
		search: "all",
	}),
	page({
		id: "features/params/routes/params.$slug",
		path: "/params/:slug",
		pattern: "/params/:slug",
		module: lazyModule(
			() => import("./features/params/routes/params.$slug.tsx"),
		),
		component: lazy(() => import("./features/params/routes/params.$slug.tsx")),
		remote: remote_features_params_routes_params__slug,
		search: "all",
	}),
	page({
		id: "features/sendouq/routes/tiers",
		path: "/tiers",
		pattern: "/tiers",
		module: lazyModule(() => import("./features/sendouq/routes/tiers.tsx")),
		component: lazy(() => import("./features/sendouq/routes/tiers.tsx")),
		preload: () => {
			void sendouqQueries.sqTiers();
		},
	}),
	page({
		id: "features/tier-list-maker/routes/tier-list-maker",
		path: "/tier-list-maker",
		pattern: "/tier-list-maker",
		module: lazyModule(
			() => import("./features/tier-list-maker/routes/tier-list-maker.tsx"),
		),
		component: lazy(
			() => import("./features/tier-list-maker/routes/tier-list-maker.tsx"),
		),
		search: "all",
	}),
	page({
		id: "features/lfg/routes/lfg",
		path: "/lfg",
		pattern: "/lfg",
		module: lazyModule(() => import("./features/lfg/routes/lfg.tsx")),
		component: lazy(() => import("./features/lfg/routes/lfg.tsx")),
		remote: remote_features_lfg_routes_lfg,
		search: "all",
		index: true,
	}),
	page({
		id: "features/lfg/routes/lfg.new",
		path: "/lfg/new",
		pattern: "/lfg/new",
		module: lazyModule(() => import("./features/lfg/routes/lfg.new.tsx")),
		component: lazy(() => import("./features/lfg/routes/lfg.new.tsx")),
		remote: remote_features_lfg_routes_lfg_new,
		search: "all",
	}),
	page({
		id: "features/lobbies/routes/lobbies",
		path: "/lobbies",
		pattern: "/lobbies",
		module: lazyModule(() => import("./features/lobbies/routes/lobbies.tsx")),
		component: lazy(() => import("./features/lobbies/routes/lobbies.tsx")),
		preload: () => {
			void lobbyQueries.lobbies();
		},
		index: true,
	}),
	page({
		id: "features/lobbies/routes/lobbies.new",
		path: "/lobbies/new",
		pattern: "/lobbies/new",
		module: lazyModule(
			() => import("./features/lobbies/routes/lobbies.new.tsx"),
		),
		component: lazy(() => import("./features/lobbies/routes/lobbies.new.tsx")),
		preload: ({ location }) => {
			void lobbyQueries.lobbyForm(
				newLobbySearchParams.parse(new URLSearchParams(location.search))
					.lobbyId,
			);
		},
	}),
	page({
		id: "features/lobbies/routes/lobbies.$id",
		path: "/lobbies/:id",
		pattern: "/lobbies/:id",
		module: lazyModule(
			() => import("./features/lobbies/routes/lobbies.$id.tsx"),
		),
		component: lazy(() => import("./features/lobbies/routes/lobbies.$id.tsx")),
		preload: ({ params, location }) => {
			const { key } = lobbySearchParams.parse(
				new URLSearchParams(location.search),
			);
			void lobbyQueries.lobbyView(params.id as string, key);
			void lobbyQueries.lobbyWeapons(params.id as string, key);
		},
		chatRooms: (params) => lobbyQueries.lobbyChatRooms(params.id),
		errorBoundary: true,
	}),
	page({
		id: "features/scrims/routes/scrims",
		path: "/scrims",
		pattern: "/scrims",
		module: lazyModule(() => import("./features/scrims/routes/scrims.tsx")),
		component: lazy(() => import("./features/scrims/routes/scrims.tsx")),
		preload: ({ location }) => {
			const filters = scrimsFiltersSearchParams.parse(
				new URLSearchParams(location.search),
			);
			void scrimPostQueries.scrimPosts(filters.associationId);
			void scrimPostQueries.scrimFilters(filters);
		},
		index: true,
	}),
	page({
		id: "features/scrims/routes/scrims.new",
		path: "/scrims/new",
		pattern: "/scrims/new",
		module: lazyModule(() => import("./features/scrims/routes/scrims.new.tsx")),
		component: lazy(() => import("./features/scrims/routes/scrims.new.tsx")),
		preload: () => {
			void scrimPostQueries.scrimPostForm();
		},
	}),
	page({
		id: "features/scrims/routes/scrims.$id",
		path: "/scrims/:id",
		pattern: "/scrims/:id",
		module: lazyModule(() => import("./features/scrims/routes/scrims.$id.tsx")),
		component: lazy(() => import("./features/scrims/routes/scrims.$id.tsx")),
		preload: ({ params }) => {
			void scrimMatchQueries.scrimMatch(params.id as string);
			void scrimMatchQueries.scrimMapByMap(params.id as string);
		},
		chatRooms: (params) => scrimMatchQueries.scrimChatRooms(params.id),
	}),
	page({
		id: "features/associations/routes/associations",
		path: "/associations",
		pattern: "/associations",
		module: lazyModule(
			() => import("./features/associations/routes/associations.tsx"),
		),
		component: lazy(
			() => import("./features/associations/routes/associations.tsx"),
		),
		remote: remote_features_associations_routes_associations,
		search: "all",
		children: [
			page({
				id: "features/associations/routes/associations.new",
				path: "/new",
				pattern: "/associations/new",
				module: lazyModule(
					() => import("./features/associations/routes/associations.new.tsx"),
				),
				component: lazy(
					() => import("./features/associations/routes/associations.new.tsx"),
				),
				remote: remote_features_associations_routes_associations_new,
				search: "all",
			}),
			{ path: "/" },
		],
	}),
	page({
		id: "features/admin/routes/admin",
		path: "/admin",
		pattern: "/admin",
		module: lazyModule(() => import("./features/admin/routes/admin.tsx")),
		component: lazy(() => import("./features/admin/routes/admin.tsx")),
		remote: remote_features_admin_routes_admin,
		search: searchKeys(adminSearchParams, helpdeskInboxSearchParams),
		errorBoundary: true,
	}),
	page({
		id: "features/admin/routes/admin.streams",
		path: "/admin/streams",
		pattern: "/admin/streams",
		module: lazyModule(
			() => import("./features/admin/routes/admin.streams.tsx"),
		),
		component: lazy(() => import("./features/admin/routes/admin.streams.tsx")),
		remote: remote_features_admin_routes_admin_streams,
		search: "all",
	}),
	page({
		id: "features/voice/routes/admin.voice",
		path: "/admin/voice",
		pattern: "/admin/voice",
		module: lazyModule(() => import("./features/voice/routes/admin.voice.tsx")),
		component: lazy(() => import("./features/voice/routes/admin.voice.tsx")),
		remote: remote_features_voice_routes_admin_voice,
		search: "all",
	}),
	page({
		id: "features/api/routes/api",
		path: "/api",
		pattern: "/api",
		module: lazyModule(() => import("./features/api/routes/api.tsx")),
		component: lazy(() => import("./features/api/routes/api.tsx")),
		remote: remote_features_api_routes_api,
		search: "all",
	}),
	page({
		id: "features/articles/routes/a",
		path: "/a",
		pattern: "/a",
		module: lazyModule(() => import("./features/articles/routes/a.tsx")),
		component: lazy(() => import("./features/articles/routes/a.tsx")),
		preload: () => void articleQueries.newestArticles(),
		index: true,
	}),
	page({
		id: "features/articles/routes/a.$slug",
		path: "/a/:slug",
		pattern: "/a/:slug",
		module: lazyModule(() => import("./features/articles/routes/a.$slug.tsx")),
		component: lazy(() => import("./features/articles/routes/a.$slug.tsx")),
		preload: ({ params }) => void articleQueries.article(params.slug as string),
	}),
	page({
		id: "features/plus-suggestions/routes/plus",
		path: "/plus",
		pattern: "/plus",
		module: lazyModule(
			() => import("./features/plus-suggestions/routes/plus.tsx"),
		),
		component: lazy(
			() => import("./features/plus-suggestions/routes/plus.tsx"),
		),
		search: "all",
		children: [
			page({
				id: "features/plus-suggestions/routes/plus.suggestions",
				path: "/suggestions",
				pattern: "/plus/suggestions",
				module: lazyModule(
					() =>
						import("./features/plus-suggestions/routes/plus.suggestions.tsx"),
				),
				component: lazy(
					() =>
						import("./features/plus-suggestions/routes/plus.suggestions.tsx"),
				),
				remote: remote_features_plus_suggestions_routes_plus_suggestions,
				search: searchKeys(plusSuggestionsSearchParams),
				errorBoundary: true,
				children: [
					page({
						id: "features/plus-suggestions/routes/plus.suggestions.new",
						path: "/new",
						pattern: "/plus/suggestions/new",
						module: lazyModule(
							() =>
								import(
									"./features/plus-suggestions/routes/plus.suggestions.new.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/plus-suggestions/routes/plus.suggestions.new.tsx"
								),
						),
						remote:
							remote_features_plus_suggestions_routes_plus_suggestions_new,
						search: "all",
					}),
					page({
						id: "features/plus-suggestions/routes/plus.suggestions.comment.$tier.$userId",
						path: "/comment/:tier/:userId",
						pattern: "/plus/suggestions/comment/:tier/:userId",
						module: lazyModule(
							() =>
								import(
									"./features/plus-suggestions/routes/plus.suggestions.comment.$tier.$userId.tsx"
								),
						),
						component: lazy(
							() =>
								import(
									"./features/plus-suggestions/routes/plus.suggestions.comment.$tier.$userId.tsx"
								),
						),
						remote:
							remote_features_plus_suggestions_routes_plus_suggestions_comment__tier__userId,
						search: "all",
					}),
					{ path: "/" },
				],
			}),
			page({
				id: "features/plus-voting/routes/plus.voting",
				path: "/voting",
				pattern: "/plus/voting",
				module: lazyModule(
					() => import("./features/plus-voting/routes/plus.voting.tsx"),
				),
				component: lazy(
					() => import("./features/plus-voting/routes/plus.voting.tsx"),
				),
				remote: remote_features_plus_voting_routes_plus_voting,
				search: "all",
			}),
			page({
				id: "features/plus-voting/routes/plus.voting.results",
				path: "/voting/results",
				pattern: "/plus/voting/results",
				module: lazyModule(
					() => import("./features/plus-voting/routes/plus.voting.results.tsx"),
				),
				component: lazy(
					() => import("./features/plus-voting/routes/plus.voting.results.tsx"),
				),
				remote: remote_features_plus_voting_routes_plus_voting_results,
				search: "all",
			}),
			{ path: "/" },
		],
	}),
	page({
		id: "features/scanner/routes/scanner",
		path: "/scanner",
		pattern: "/scanner",
		module: lazyModule(() => import("./features/scanner/routes/scanner.tsx")),
		component: lazy(() => import("./features/scanner/routes/scanner.tsx")),
		search: "all",
	}),
	...(devOnly
		? [
				page({
					id: "features/admin/routes/generate-images",
					path: "/admin/generate-images",
					pattern: "/admin/generate-images",
					module: lazyModule(
						() => import("./features/admin/routes/generate-images.tsx"),
					),
					component: lazy(
						() => import("./features/admin/routes/generate-images.tsx"),
					),
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/admin/routes/og-images",
					path: "/admin/og-images",
					pattern: "/admin/og-images",
					module: lazyModule(
						() => import("./features/admin/routes/og-images.tsx"),
					),
					component: lazy(
						() => import("./features/admin/routes/og-images.tsx"),
					),
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/changelog/routes/changelog-image",
					path: "/admin/changelog-image",
					pattern: "/admin/changelog-image",
					module: lazyModule(
						() => import("./features/changelog/routes/changelog-image.tsx"),
					),
					component: lazy(
						() => import("./features/changelog/routes/changelog-image.tsx"),
					),
					remote: remote_features_changelog_routes_changelog_image,
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/comp-analyzer/routes/comp-analyzer.all-ranges",
					path: "/comp-analyzer/all-ranges",
					pattern: "/comp-analyzer/all-ranges",
					module: lazyModule(
						() =>
							import(
								"./features/comp-analyzer/routes/comp-analyzer.all-ranges.tsx"
							),
					),
					component: lazy(
						() =>
							import(
								"./features/comp-analyzer/routes/comp-analyzer.all-ranges.tsx"
							),
					),
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/bracket-test/routes/bracket-test",
					path: "/bracket-test",
					pattern: "/bracket-test",
					module: lazyModule(
						() => import("./features/bracket-test/routes/bracket-test.tsx"),
					),
					component: lazy(
						() => import("./features/bracket-test/routes/bracket-test.tsx"),
					),
					search: "all",
					children: [
						...(devOnly
							? [
									page({
										id: "features/bracket-test/routes/bracket-test.index",
										path: "/",
										pattern: "/bracket-test",
										module: lazyModule(
											() =>
												import(
													"./features/bracket-test/routes/bracket-test.index.tsx"
												),
										),
										component: lazy(
											() =>
												import(
													"./features/bracket-test/routes/bracket-test.index.tsx"
												),
										),
										search: "all",
										index: true,
									}),
								]
							: []),
					],
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/match-page-test/routes/match-page-test",
					path: "/match-page-test",
					pattern: "/match-page-test",
					module: lazyModule(
						() =>
							import("./features/match-page-test/routes/match-page-test.tsx"),
					),
					component: lazy(
						() =>
							import("./features/match-page-test/routes/match-page-test.tsx"),
					),
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/feed/routes/feed-sources",
					path: "/feed-sources",
					pattern: "/feed-sources",
					module: lazyModule(
						() => import("./features/feed/routes/feed-sources.tsx"),
					),
					component: lazy(
						() => import("./features/feed/routes/feed-sources.tsx"),
					),
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/map-planner/routes/plans.map-tool",
					path: "/plans/map-tool",
					pattern: "/plans/map-tool",
					module: lazyModule(
						() => import("./features/map-planner/routes/plans.map-tool.tsx"),
					),
					component: lazy(
						() => import("./features/map-planner/routes/plans.map-tool.tsx"),
					),
					remote: remote_features_map_planner_routes_plans_map_tool,
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/map-planner/routes/plans.map-gallery",
					path: "/plans/map-gallery",
					pattern: "/plans/map-gallery",
					module: lazyModule(
						() => import("./features/map-planner/routes/plans.map-gallery.tsx"),
					),
					component: lazy(
						() => import("./features/map-planner/routes/plans.map-gallery.tsx"),
					),
					remote: remote_features_map_planner_routes_plans_map_gallery,
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/lobbies/routes/lobbies.weapon-roll-test",
					path: "/lobbies/weapon-roll-test",
					pattern: "/lobbies/weapon-roll-test",
					module: lazyModule(
						() =>
							import("./features/lobbies/routes/lobbies.weapon-roll-test.tsx"),
					),
					component: lazy(
						() =>
							import("./features/lobbies/routes/lobbies.weapon-roll-test.tsx"),
					),
					search: "all",
				}),
			]
		: []),
	...(devOnly
		? [
				page({
					id: "features/dev-tools/routes/dev.errors.$kind",
					path: "/dev/errors/:kind",
					pattern: "/dev/errors/:kind",
					module: lazyModule(
						() => import("./features/dev-tools/routes/dev.errors.$kind.tsx"),
					),
					component: lazy(
						() => import("./features/dev-tools/routes/dev.errors.$kind.tsx"),
					),
					remote: remote_features_dev_tools_routes_dev_errors__kind,
					search: "all",
					errorBoundary: true,
				}),
			]
		: []),
	notFound(),
];

/**
 * Paths of the resource routes (`resource-routes.server.ts`), which links reach with a document request
 * instead of a client navigation.
 */
export const RESOURCE_PATTERNS = [
	"/patrons-list",
	"/health",
	"/sidenav",
	"/avatar-accessory",
	"/avatar-accessory/download",
	"/sse",
	"/sse/:connectionId/topics",
	"/sse/:connectionId/presence",
	"/presence/activity",
	"/presence/choice",
	"/notifications/seen",
	"/notifications/subscribe",
	"/user-card/:id/friendship",
	"/user-card/:id/note",
	"/user-report/:id",
	"/events.ics",
	"/search",
	"/u/:identifier/seasons/summary-graphic",
	"/trophies/:id/wins/:userId",
	"/trophies/:id/model",
	"/trophies/:id/tournaments",
	"/trophies/:id/placements/:userId",
	"/trophies/:id/backfill/:seriesId",
	"/calendar/venue-search",
	"/calendar.ics",
	"/map-notes",
	"/to/search",
	"/to/:id/stations/display/stream",
	"/to/:id/stream-queue",
	"/to/:id/admin/import-teams",
	"/to/:id/subs",
	"/to/:id/broadcast/:channel/stream",
	"/to/:id/broadcast/:channel/signal",
	"/to/:id/broadcast/:channel/game",
	"/broadcast/program/stream",
	"/broadcast/scanner",
	"/art/tags",
	"/friends-for-adding",
	"/weapon-usage",
	"/api/chat/rooms",
	"/api/chat/rooms/:id",
	"/api/chat/rooms/:id/messages",
	"/api/chat/rooms/:id/read",
	"/api/chat/rooms/:id/mentions/seen",
	"/api/chat/custom-images",
	"/link-embed/*",
	"/api/voice/rooms/:id",
	"/api/voice/telemetry",
	"/api/voice/webhook",
	"/api/layout",
	"/api/notifications",
	"/api/status",
	"/plus/list",
	"/end-season",
	"/patrons",
	"/progress-lobby",
	"/refresh-caches",
	"/run-routine",
	"/set-plus-voting-active",
	"/ingest",
	"/api/user/:identifier",
	"/api/user/:identifier/ids",
	"/api/user/:userId/active-match",
	"/api/calendar/:year/:week",
	"/api/sendouq/active-match/:userId",
	"/api/sendouq/match/:matchId",
	"/api/tournament/:id",
	"/api/tournament/:id/matches",
	"/api/tournament/:id/teams",
	"/api/tournament/:id/players",
	"/api/tournament/:id/casted",
	"/api/tournament/:id/brackets/:bidx",
	"/api/tournament/:id/brackets/:bidx/standings",
	"/api/tournament-match/:id",
	"/api/org/:id",
	"/api/team/:id",
	"/api/tournament/:id/seeds",
	"/api/tournament/:id/starting-brackets",
	"/api/tournament/:id/streams",
	"/api/tournament/:id/teams/upsert",
	"/api/tournament/:id/teams/:teamId/add-member",
	"/api/tournament/:id/teams/:teamId/remove-member",
	"/api/tournament/:id/teams/:teamId/update-member-ign",
	"/short/:customUrl",
	"/theme",
	"/auth",
	"/auth/callback",
	"/auth/refresh",
	"/auth/create-link",
	"/auth/login",
	"/auth/logout",
	"/auth/impersonate",
	"/auth/impersonate/stop",
	"/discord/linked-role",
	"/discord/oauth-callback",
] as const;

/** Resource routes of the dev tools, served in development only. */
export const DEV_RESOURCE_PATTERNS = [
	"/dev/identity",
	"/dev/scenarios",
	"/dev/requests",
	"/dev/requests/:id",
	"/dev/log-in-as",
	"/dev/server",
	"/dev/notifications",
	"/dev/events",
	"/dev/server-console",
	"/dev/users",
] as const;

export const resourcePatterns: readonly string[] = devOnly
	? [...RESOURCE_PATTERNS, ...DEV_RESOURCE_PATTERNS]
	: RESOURCE_PATTERNS;

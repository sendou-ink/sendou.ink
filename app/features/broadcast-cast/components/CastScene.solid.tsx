// twin-of: CastScene.tsx@75ed77f56c39
import { Match, Switch } from "solid-js";
import type { BroadcastView } from "~/features/broadcast/broadcast-types";
import { viewState } from "~/features/broadcast/broadcast-utils";
import type {
	BroadcastSceneLayer,
	BroadcastSceneSet,
} from "~/features/broadcast/components/BroadcastOverlay";
import { useObsCaptureMute } from "../broadcast-cast-hooks";
import "../broadcast-cast-fonts.css";
import { CAST_THEME_CLASSES } from "../broadcast-cast-theme";
import type { CastBroadcastState } from "../broadcast-cast-types";
import { needsFeaturedMatch } from "../broadcast-cast-utils";
import { BracketScene } from "./BracketScene";
import { CasterCameras, CastersScene } from "./CastersScene";
import { GameScene } from "./GameScene";
import { HoldScene } from "./HoldScene";
import { MapsScene } from "./MapsScene";
import { MusicPlayer } from "./MusicPlayer";
import { ReplaysScene } from "./ReplaysScene";
import { ResultsScene } from "./ResultsScene";
import { RostersScene } from "./RostersScene";
import { Stinger } from "./Stinger";
import { TeamScene } from "./TeamScene";

/** The cast overlay's scenes as they register into `BroadcastOverlay`. */
export const CAST_SCENE_SET: BroadcastSceneSet<CastBroadcastState> = {
	Scene: CastScene,
	Stinger,
	Underlay: CastUnderlay,
	themeClasses: CAST_THEME_CLASSES,
};

/**
 * Under every scene: the casters' cameras (heard on every scene, seen on Casters), the music player, and the capture
 * card muted off the Game scene.
 */
function CastUnderlay(props: {
	state: CastBroadcastState;
	view: BroadcastView;
	layers: BroadcastSceneLayer<CastBroadcastState>[];
}) {
	useObsCaptureMute(() => props.layers[0].state[props.view].scene === "game");

	return (
		<>
			<CasterCameras
				state={props.state}
				view={props.view}
				layers={props.layers}
			/>
			<MusicPlayer state={props.state} view={props.view} />
		</>
	);
}

/**
 * The view's scene of the view's match (on live the one on air, see `viewState`). A scene showing the match's teams
 * falls back to the break scene while there is none, e.g. before the first Take. The break's "up
 * next" shows the featured match whatever is on air. A scene this code doesn't know, e.g. added by a deploy the page
 * predates, shows nothing.
 */
function CastScene(props: { state: CastBroadcastState; view: BroadcastView }) {
	const state = () => viewState(props.state, props.view);
	const scene = () => state()[props.view].scene;

	return (
		<Switch>
			<Match
				when={
					!state().match &&
					needsFeaturedMatch(scene(), state()[props.view].teamPick)
				}
			>
				<HoldScene scene="break" state={props.state} view={props.view} />
			</Match>
			<Match when={scene() === "game"}>
				<GameScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "rosters"}>
				<RostersScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "maps"}>
				<MapsScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "casters"}>
				<CastersScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "results"}>
				<ResultsScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "replays"}>
				<ReplaysScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "bracket"}>
				<BracketScene state={state()} view={props.view} />
			</Match>
			<Match when={scene() === "team"}>
				<TeamScene state={state()} view={props.view} />
			</Match>
			<Match
				when={
					scene() === "starting" ||
					scene() === "break" ||
					scene() === "technical" ||
					scene() === "ending"
				}
			>
				<HoldScene
					scene={scene() as "starting" | "break" | "technical" | "ending"}
					state={props.state}
					view={props.view}
				/>
			</Match>
		</Switch>
	);
}

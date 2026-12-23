import { type Accessor, createEffect } from "solid-js";
import * as v from "valibot";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { staleBuild } from "~/modules/server-functions/stale-build";
import { GIT_COMMIT } from "~/utils/git-commit";

const reloadedForCommitPersisted = PersistedState.define({
	key: "reloadedForCommit",
	storage: "session",
	schema: v.string(),
	default: "",
});

const staleBuildReloadedFromPersisted = PersistedState.define({
	key: "staleBuildReloadedFrom",
	storage: "session",
	schema: v.string(),
	default: "",
});

/**
 * Reloads when the server reports a different build than this client's JS, since long-open revalidating
 * pages (SendouQ looking above all) would otherwise run old code against new query data, or refuses a
 * server function call as an older build's (see `~/modules/server-functions/stale-build`).
 * Waits while `canReload()` is false, like during a voice call a reload would drop.
 */
export function useReloadOnNewDeploy(
	serverCommit: Accessor<string>,
	options: { canReload: Accessor<boolean> },
) {
	createEffect(
		() => ({ commit: serverCommit(), canReload: options.canReload() }),
		({ commit, canReload }) => {
			if (!canReload) return;
			if (!GIT_COMMIT || !commit || commit === GIT_COMMIT) return;

			// the same build is never retried, so a reload not serving the new bundle can't loop
			if (PersistedState.read(reloadedForCommitPersisted) === commit) {
				return;
			}

			PersistedState.write(reloadedForCommitPersisted, commit);
			window.location.reload();
		},
	);
	useReloadOnStaleBuild(options.canReload);
}

/** Reloads onto the deployed build once the server refused a server function call of this client as an older build's, when `canReload()`. */
export function useReloadOnStaleBuild(canReload: Accessor<boolean>) {
	createEffect(
		() => staleBuild() && canReload(),
		(shouldReload) => {
			if (!shouldReload || !GIT_COMMIT) return;

			// once per build of this client, a reload serving the same build again can't loop
			if (PersistedState.read(staleBuildReloadedFromPersisted) === GIT_COMMIT) {
				return;
			}

			PersistedState.write(staleBuildReloadedFromPersisted, GIT_COMMIT);
			window.location.reload();
		},
	);
}

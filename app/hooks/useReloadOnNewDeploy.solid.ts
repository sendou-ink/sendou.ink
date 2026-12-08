// twin-of: useReloadOnNewDeploy.ts@e75259f92427
import { type Accessor, createEffect } from "solid-js";
import * as v from "valibot";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { GIT_COMMIT } from "~/utils/git-commit";

const reloadedForCommitPersisted = PersistedState.define({
	key: "reloadedForCommit",
	storage: "session",
	schema: v.string(),
	default: "",
});

/**
 * Reloads when the server reports a different build than this client's JS, since long-open revalidating
 * pages (SendouQ looking above all) would otherwise run old code against new loader data.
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
}

import {
	createEffect,
	createMemo,
	Errored,
	Loading,
	lazy,
	onSettled,
	Show,
} from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import { voiceClient } from "../voice-client";
import { useVoiceSnapshot } from "../voice-hooks";

const VoiceCall = IS_E2E_TEST_RUN
	? lazy(() => import("./FakeVoiceCall"), { export: "FakeVoiceCall" })
	: lazy(() => import("./VoiceCall"), { export: "VoiceCall" });

export function VoiceCallHost() {
	const snapshot = useVoiceSnapshot();
	const user = useUser();
	const inputMode = createMemo(() =>
		user()?.preferences.voicePushToTalk ? "PUSH_TO_TALK" : "OPEN_MIC",
	);
	const call = () => snapshot().call;
	const voiceSessionId = createMemo(() =>
		call()?.credentials ? call()?.voiceSessionId : null,
	);

	createEffect(inputMode, (mode) => voiceClient.setInputMode(mode), {
		defer: true,
	});

	onSettled(() => {
		const stopClient = voiceClient.start();
		voiceClient.setInputMode(inputMode());

		const handlePageHide = () => voiceClient.leaveOnPageClose();
		window.addEventListener("pagehide", handlePageHide);

		void voiceClient.rejoinAfterReload();

		if (document.visibilityState === "hidden") voiceClient.setPageHidden(true);
		const handleVisibilityChange = () =>
			voiceClient.setPageHidden(document.visibilityState === "hidden");
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			stopClient();
			window.removeEventListener("pagehide", handlePageHide);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	});

	return (
		<Show when={voiceSessionId()} keyed>
			{(_voiceSessionId) => (
				<Errored fallback={null}>
					<Loading fallback={null}>
						<VoiceCall
							roomId={call()?.roomId ?? 0}
							roomUrl={call()?.credentials?.roomUrl ?? ""}
							token={call()?.credentials?.token ?? ""}
						/>
					</Loading>
				</Errored>
			)}
		</Show>
	);
}

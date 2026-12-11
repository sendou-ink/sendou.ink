// twin-of: ObsCaptureCardField.tsx@867a1c1e972f
import { createSignal } from "solid-js";
import { FormMessage } from "~/components/FormMessage";
import * as ObsWebSocket from "~/features/broadcast/core/ObsWebSocket";
import { FormField } from "~/form/FormField";
import { useFormValue } from "~/form/SendouForm";
import { useDebounce } from "~/hooks/useDebounce";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { broadcastObsInputNameSelectField } from "../broadcast-cast-schemas";

/** How long the port and password stay unchanged before the sources are read from OBS with them. */
const LOAD_SOURCES_DEBOUNCE_MS = 500;

/** Why the sources didn't load, for the message under the field. */
type LoadProblem =
	| "no-sources"
	| Exclude<ObsWebSocket.ListCaptureCardSourcesResult["type"], "sources">;

/**
 * The capture card source field of the OBS audio form: a dropdown of the sources in the OBS on this computer, read with
 * the port and password filled in above it whenever they change, or a text field while OBS can't be read.
 */
export function ObsCaptureCardField() {
	const { t } = useTranslation(["broadcast"]);
	const port = useFormValue("port");
	const password = useFormValue("password");
	const inputName = useFormValue("inputName");
	const [sourceNames, setSourceNames] = createSignal<string[] | null>(null);
	const [problem, setProblem] = createSignal<LoadProblem | null>(null);
	let latestLoad = 0;
	let latestPort: unknown;
	let latestPassword: unknown;

	useDebounce(
		async () => {
			const load = ++latestLoad;
			const result = await ObsWebSocket.listCaptureCardSources({
				port: Number(latestPort),
				password:
					typeof latestPassword === "string" && latestPassword
						? latestPassword
						: null,
			});
			if (load !== latestLoad) return;

			const names = result.type === "sources" ? result.names : [];
			setSourceNames(names.length > 0 ? names : null);
			setProblem(
				result.type !== "sources"
					? result.type
					: names.length > 0
						? null
						: "no-sources",
			);
		},
		LOAD_SOURCES_DEBOUNCE_MS,
		() => {
			latestPort = port();
			latestPassword = password();

			return [latestPort, latestPassword];
		},
	);

	const options = () => {
		const names = sourceNames();
		if (!names) return null;

		const saved = inputName();
		const savedName = typeof saved === "string" && saved ? saved : null;

		return [
			...names,
			...(savedName && !names.includes(savedName) ? [savedName] : []),
		].map((name) => ({ value: name, label: name }));
	};

	return (
		<div class="stack sm">
			{options() ? (
				<FormField
					name="inputName"
					field={broadcastObsInputNameSelectField}
					options={options()}
				/>
			) : (
				<FormField name="inputName" />
			)}
			{problem() === "unreachable" ? (
				<FormMessage type="info" spaced={false}>
					{t("broadcast:dashboard.setup.obsSources.unreachable")}
				</FormMessage>
			) : problem() === "wrong-password" ? (
				<FormMessage type="error" spaced={false}>
					{t("broadcast:dashboard.setup.obsSources.wrongPassword")}
				</FormMessage>
			) : problem() === "no-sources" ? (
				<FormMessage type="info" spaced={false}>
					{t("broadcast:dashboard.setup.obsSources.none")}
				</FormMessage>
			) : null}
		</div>
	);
}

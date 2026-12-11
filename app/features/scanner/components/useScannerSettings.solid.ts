// twin-of: useScannerSettings.ts@20076cf51b34
import type { Accessor } from "solid-js";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { type ScannerSettings, scannerSettingsPersisted } from "./settings";

/** The current scanner settings, following changes from any tab. */
export function useScannerSettings(): Accessor<ScannerSettings> {
	return usePersistedState(scannerSettingsPersisted)[0];
}

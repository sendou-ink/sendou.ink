import { usePersistedState } from "~/modules/persisted-state/hooks";
import { type ScannerSettings, scannerSettingsPersisted } from "./settings";

/** The current scanner settings, following changes from any tab. */
export function useScannerSettings(): ScannerSettings {
	return usePersistedState(scannerSettingsPersisted)[0];
}

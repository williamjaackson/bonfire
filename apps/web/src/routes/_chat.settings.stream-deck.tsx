import { createFileRoute } from "@tanstack/react-router";

import { StreamDeckSettingsPanel } from "../components/settings/StreamDeckSettingsPanel";

export const Route = createFileRoute("/_chat/settings/stream-deck")({
  component: StreamDeckSettingsPanel,
});

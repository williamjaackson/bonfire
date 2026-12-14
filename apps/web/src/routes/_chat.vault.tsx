import { createFileRoute } from "@tanstack/react-router";
import { VaultPage } from "../components/VaultPage";

export const Route = createFileRoute("/_chat/vault")({
  component: VaultPage,
});

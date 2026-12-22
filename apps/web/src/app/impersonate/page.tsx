import { TokenAction } from "@/components/token-action";

export default function Page() {
  return (
    <TokenAction title="Support access" subtitle="Open this workspace as its owner. The session is recorded." action="Start session"
      path="/auth/impersonation" done="Support session started." next="/dashboard" nextLabel="Open dashboard" />
  );
}

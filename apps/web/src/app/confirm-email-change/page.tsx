import { TokenAction } from "@/components/token-action";

export default function Page() {
  return (
    <TokenAction title="Confirm your new email" subtitle="Finish changing the email you log in with." action="Confirm email change"
      path="/auth/email/change/confirm" done="Your email has been changed." next="/login" nextLabel="Go to log in" />
  );
}

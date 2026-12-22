import { SiteEditor } from "./site-editor";

// One site per workspace: the API resolves it from the session, so the URL id is not used.
export default function Page() {
  return <SiteEditor />;
}

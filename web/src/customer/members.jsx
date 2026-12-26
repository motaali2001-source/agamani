import { useRouter } from "../shared/router.jsx";
import { Button, Empty, TopBar } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";

/** Screens that need an account show this until someone signs in. "root" is a screen reached from the tabs, with no way back. */
export function Members({ title, text = "It only takes a few seconds.", children, root = false }) {
  const { user, needUser } = useStore(),
    { back } = useRouter();
  return (
    <main className="page members">
      <TopBar title={title} onBack={root ? undefined : () => back()} />
      {user?.name ? (
        children
      ) : (
        <Empty title="Sign in to see this" text={text}>
          <Button onClick={needUser}>Sign in</Button>
        </Empty>
      )}
    </main>
  );
}

import { AppHeader } from "../components/AppHeader";
import { Button } from "../ui/Button";
import { navigate } from "../lib/router";

export default function NotFound() {
  return (
    <div className="min-h-dvh bg-bg">
      <AppHeader />
      <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
        <h1 className="text-xl font-semibold">העמוד לא נמצא</h1>
        <Button variant="primary" onClick={() => navigate("/")}>
          לכל התבניות
        </Button>
      </main>
    </div>
  );
}

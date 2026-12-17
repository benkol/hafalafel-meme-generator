import { lazy, Suspense, useEffect } from "react";
import { ToastProvider } from "./ui/Toast";
import { matchRoute, useLocation } from "./lib/router";
import { trackVisit } from "./lib/local";
import Home from "./pages/Home";
import TemplatePage from "./pages/TemplatePage";
import NotFound from "./pages/NotFound";

// The editor (Fabric, fonts list) loads only when it opens.
const Editor = lazy(() => import("./editor/Editor"));
const DesignPreview = lazy(() => import("./pages/DesignPreview"));
const SubmitTemplate = lazy(() => import("./pages/SubmitTemplate"));
const SharedMeme = lazy(() => import("./pages/SharedMeme"));
const AdminApp = lazy(() => import("./admin/AdminApp"));

export default function App() {
  const route = matchRoute(useLocation());
  // One anonymous "visit" per browser per day; admin and design pages don't count.
  useEffect(() => {
    if (route.name !== "admin" && route.name !== "design") trackVisit();
  }, [route.name]);
  return (
    <ToastProvider>
      <Suspense fallback={<div className="min-h-dvh bg-bg" aria-busy />}>
        {route.name === "home" && <Home />}
        {route.name === "template" && <TemplatePage key={route.slug} slug={route.slug} />}
        {route.name === "edit" && <Editor key={route.slug ?? "own"} slug={route.slug} />}
        {route.name === "meme" && <SharedMeme key={route.code} code={route.code} />}
        {route.name === "design" && <DesignPreview />}
        {route.name === "submit" && <SubmitTemplate />}
        {route.name === "admin" && <AdminApp path={route.path} />}
        {route.name === "notfound" && <NotFound />}
      </Suspense>
    </ToastProvider>
  );
}

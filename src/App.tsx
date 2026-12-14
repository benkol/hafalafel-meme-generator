import { ToastProvider } from "./ui/Toast";
import DesignPreview from "./pages/DesignPreview";

// Phase 1: the app shows the design system preview. Real routes (/, /t/:slug, /edit, /admin) arrive in phase 2.
export default function App() {
  return (
    <ToastProvider>
      <DesignPreview />
    </ToastProvider>
  );
}

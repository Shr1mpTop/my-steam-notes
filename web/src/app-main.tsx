import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import { DeckApp } from "./deck/DeckApp";

createRoot(document.getElementById("root")!).render(<DeckApp />);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/fredoka/latin-500.css";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/fredoka/latin-ext-500.css";
import "@fontsource/fredoka/latin-ext-700.css";
import "@fontsource/orbitron/latin-700.css";
import "@fontsource/share-tech-mono/latin-400.css";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/cinzel/latin-ext-700.css";
import "@fontsource/plus-jakarta-sans/latin-500.css";
import "@fontsource/plus-jakarta-sans/latin-700.css";
import "@fontsource/plus-jakarta-sans/latin-ext-500.css";
import "@fontsource/plus-jakarta-sans/latin-ext-700.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "@fontsource/shippori-mincho/latin-ext-700.css";
import "@fontsource/zen-kaku-gothic-new/latin-500.css";
import "@fontsource/zen-kaku-gothic-new/latin-700.css";
import "@fontsource/zen-kaku-gothic-new/latin-ext-500.css";
import "@fontsource/zen-kaku-gothic-new/latin-ext-700.css";
import { Host } from "./Host.tsx";
import { Phone } from "./Phone.tsx";
import "./styles.css";

const isHost = location.pathname.replace(/\/+$/, "") === "/host";

createRoot(document.getElementById("root")!).render(<StrictMode>{isHost ? <Host /> : <Phone />}</StrictMode>);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Host } from "./Host.tsx";
import { Phone } from "./Phone.tsx";
import "./styles.css";

const isHost = location.pathname.replace(/\/+$/, "") === "/host";

createRoot(document.getElementById("root")!).render(<StrictMode>{isHost ? <Host /> : <Phone />}</StrictMode>);

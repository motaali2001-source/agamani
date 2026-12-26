import { createRoot } from "react-dom/client";
import "../shared/base.css";
import "../shared/map.css";
import "../shared/partner.css";
import "./restaurant.css";
import { startWorker } from "../shared/device.js";
import { App } from "./App.jsx";

createRoot(document.getElementById("root")).render(<App />);
startWorker();

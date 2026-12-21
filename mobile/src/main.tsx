import "@/app/globals.css";
import { createRoot } from "react-dom/client";
import { installApi } from "./api";
import App from "./App";

installApi();
createRoot(document.getElementById("root")!).render(<App />);

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

// Decorative motion is off under automation (WebDriver): content must never depend on an animation
// having run, and screenshots and clicks then see the final layout.
if (navigator.webdriver) document.documentElement.classList.add("no-motion");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

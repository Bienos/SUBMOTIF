// Copy buttons for the checksum and the shell commands. Progressive enhancement: the buttons are `hidden` in the
// HTML and shown here, so without JavaScript (or without clipboard access) nothing on the page is a dead control.
(() => {
  const canCopy = !!(navigator.clipboard && navigator.clipboard.writeText) && window.isSecureContext;
  const pl = document.documentElement.lang === "pl";
  const words = pl ? { ok: "Skopiowano", fail: "Nie udało się skopiować" } : { ok: "Copied", fail: "Copy failed" };
  for (const btn of document.querySelectorAll("button[data-copy]")) {
    const target = document.getElementById(btn.dataset.copy);
    if (!target || !canCopy) continue;
    btn.hidden = false;
    btn.addEventListener("click", async () => {
      const label = btn.textContent;
      try {
        await navigator.clipboard.writeText(target.textContent.trim());
        btn.textContent = words.ok;
      } catch {
        btn.textContent = words.fail;
      }
      setTimeout(() => { btn.textContent = label; }, 1800);
    });
  }
})();

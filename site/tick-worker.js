// Timer for the jam scheduler: runs off the main thread so painting and background-tab throttling cannot delay it.
let id = null;
onmessage = (e) => { clearInterval(id); if (e.data > 0) id = setInterval(() => postMessage(0), e.data); };

// Sizes the club-booth iframe to its content (the embedded page reports its height).
(function () {
  var frames = document.querySelectorAll(".studio-frame");
  if (!frames.length) return;
  window.addEventListener("message", function (e) {
    var h = e.data && e.data.submotifBooth && e.data.submotifBooth.height;
    if (typeof h !== "number" || h < 100 || h > 4000) return;
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) { frames[i].style.height = h + "px"; frames[i].style.minHeight = "0"; frames[i].style.maxHeight = "none"; }
    }
  });
})();

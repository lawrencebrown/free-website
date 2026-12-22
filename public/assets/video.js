// Swaps the picture for the video when someone presses play. Until then nothing is loaded from YouTube.
document.addEventListener('click', event => {
  const button = event.target.closest('[data-video]');
  if (!button || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  const frame = document.createElement('iframe');
  frame.src = `https://www.youtube-nocookie.com/embed/${button.dataset.video}?autoplay=1`;
  frame.title = 'Video';
  frame.allow = 'autoplay; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  button.parentElement.replaceChildren(frame);
  frame.focus();
});

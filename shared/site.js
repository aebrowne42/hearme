// Full-screen photo viewer. Without it, photo links simply open the picture.
(() => {
  const links = [...document.querySelectorAll('a[data-zoom]')];
  if (!links.length || !window.HTMLDialogElement) return;
  const box = document.createElement('dialog');
  box.className = 'viewer';
  box.setAttribute('aria-label', 'Photo');
  box.innerHTML = '<img alt=""><p class="viewer__caption"></p><button class="viewer__prev" aria-label="Previous photo">←</button><button class="viewer__next" aria-label="Next photo">→</button><button class="viewer__close">Close</button>';
  document.body.append(box);
  const img = box.querySelector('img'), cap = box.querySelector('p');
  let set = [], at = 0;
  const show = i => {
    at = (i + set.length) % set.length;
    img.src = set[at].href;
    img.alt = set[at].querySelector('img').alt;
    cap.textContent = set[at].closest('figure')?.querySelector('figcaption')?.textContent || '';
  };
  links.forEach(a => a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const gallery = a.closest('.gallery');
    set = gallery ? [...gallery.querySelectorAll('a[data-zoom]')] : [a];
    box.classList.toggle('is-single', set.length < 2);
    show(set.indexOf(a));
    box.showModal();
  }));
  box.querySelector('.viewer__prev').onclick = () => show(at - 1);
  box.querySelector('.viewer__next').onclick = () => show(at + 1);
  box.querySelector('.viewer__close').onclick = () => box.close();
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
  });
  let x0 = null;
  box.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', e => {
    const d = e.changedTouches[0].clientX - x0;
    if (Math.abs(d) > 50) show(at + (d < 0 ? 1 : -1));
  });
})();

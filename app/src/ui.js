import {mountSound} from './sound.js';
export const friendsLink = __ONLINE__ ? '<a class="friends-link" id="friends" href="/new">Challenge your friends <span aria-hidden="true">↗</span></a>' : '';
const modal = document.querySelector('dialog');
const main = document.querySelector('main');
export const homeLink = `<button type="button" id="home" class="quiet">Back to the group</button>`;
export function display(content, focus = 'h1') {
  main.innerHTML = content;
  mountSound(main);
  window.scrollTo(0, 0);
  if (focus) main.querySelector(focus)?.focus({ preventScroll: focus === 'h1' });
}
export function openDialog(content) {
  const trigger = document.activeElement;
  modal.innerHTML = content;
  modal.setAttribute('aria-label', modal.querySelector('h2').textContent);
  modal.addEventListener(
    'close',
    () => {
      modal.replaceChildren();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    },
    { once: true },
  );
  modal.querySelector('#close').addEventListener('click', () => modal.close());
  modal.showModal();
}

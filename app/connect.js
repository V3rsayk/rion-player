const form = document.querySelector('form');
const address = document.querySelector('#server');
const button = document.querySelector('button');
const status = document.querySelector('[role="status"]');

window.rion.server().then(server => {
  address.value = server;
  address.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  button.disabled = true;
  status.textContent = 'Connecting…';
  try {
    const error = await window.rion.connect(address.value);
    status.textContent = error;
    if (error) address.focus();
  } catch {
    status.textContent = 'Could not connect. Try again.';
  } finally {
    button.disabled = false;
  }
});

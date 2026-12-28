const el = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });

export const closeDialogs = () => document.querySelectorAll('dialog.ask').forEach((d) => d.close());

// The app's own yes/no popup; resolves false on cancel, Escape, a tap outside or closeDialogs().
export function ask(title, message, confirmLabel, kind = '', cancelLabel = 'Cancel') {
  closeDialogs();
  const dialog = el('dialog', 'ask', '');
  const heading = el('h2', '', title);
  const text = el('p', 'sub', message);
  heading.id = 'ask-title';
  text.id = 'ask-text';
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.setAttribute('aria-describedby', text.id);
  const yes = el('button', `btn ${kind}`, confirmLabel);
  // Without a cancel label the popup only informs.
  const no = el('button', 'btn ghost', cancelLabel ?? '');
  yes.type = no.type = 'button';
  dialog.append(heading, text, yes, ...(cancelLabel ? [no] : []));
  document.body.append(dialog);
  return new Promise((resolve) => {
    let answer = false;
    yes.addEventListener('click', () => {
      answer = true;
      dialog.close();
    });
    no.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(answer);
    });
    dialog.showModal();
    (cancelLabel ? no : yes).focus();
  });
}

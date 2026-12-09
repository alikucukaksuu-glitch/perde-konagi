'use strict';
const form = document.getElementById('bank-post');
if (form?.method === 'post' && new URL(form.action).protocol === 'https:')
  HTMLFormElement.prototype.submit.call(form);

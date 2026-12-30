(function () {
  const API = '/api/chat';
  const EMAIL = 'contactkrishnaworks@gmail.com';
  const SLOW_AFTER = 8000;   // when to say it is still working
  const GIVE_UP_AFTER = 45000;

  const log = document.getElementById('twin-log');
  const form = document.getElementById('twin-form');
  const input = document.getElementById('twin-input');
  const send = form.querySelector('button');
  const picks = document.querySelectorAll('.twin-picks button');
  let history = [];
  let busy = false;

  document.getElementById('twin').hidden = false;

  // Always textContent: nothing a visitor or the AI writes is treated as HTML.
  function add(text, kind) {
    const p = document.createElement('p');
    p.className = 'msg ' + kind;
    p.textContent = text;
    log.appendChild(p);
    log.scrollTop = log.scrollHeight;
    return p;
  }

  function addProblem(text) {
    const p = add(text + ' You can also email me: ', 'problem');
    const a = document.createElement('a');
    a.href = 'mailto:' + EMAIL;
    a.textContent = EMAIL;
    p.appendChild(a);
    log.scrollTop = log.scrollHeight;
  }

  function setBusy(on) {
    busy = on;
    // aria-disabled keeps keyboard focus where it is; ask() ignores presses while busy.
    [send, ...picks].forEach(b => b.setAttribute('aria-disabled', String(on)));
  }

  async function ask(question) {
    const text = question.trim().slice(0, 500);
    if (!text || busy) return;
    setBusy(true);
    add(text, 'you');
    input.value = '';

    const wait = add('Thinking…', 'bot wait');
    const slow = setTimeout(() => {
      wait.textContent = 'Still thinking…';
    }, SLOW_AFTER);
    const stop = new AbortController();
    const giveUp = setTimeout(() => stop.abort(), GIVE_UP_AFTER);

    let reply = '';
    let problem = '';
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history }),
        signal: stop.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.reply === 'string' && data.reply.trim()) reply = data.reply;
      else problem = typeof data.error === 'string' ? data.error : 'Something went wrong. Please try again.';
    } catch (err) {
      problem = "I couldn't reach the chat. Please try again.";
    }

    clearTimeout(slow);
    clearTimeout(giveUp);
    wait.remove();
    if (reply) {
      add(reply, 'bot');
      // The server reads the last 6 messages, 500 characters each, so send only that.
      history.push({ role: 'user', content: text }, { role: 'assistant', content: reply.slice(0, 500) });
      history = history.slice(-6);
    } else {
      addProblem(problem);
      if (!input.value) input.value = text; // so they can try again
    }
    setBusy(false);
  }

  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
  picks.forEach(b => b.addEventListener('click', () => ask(b.textContent)));
})();

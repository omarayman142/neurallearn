const byId = id => document.getElementById(id);
const query = byId('query');
const tool = byId('tool');
const source = byId('source');
const results = byId('results');
const feedback = byId('feedback');
const submit = byId('submit');
const form = byId('ask');
const featureControls = document.querySelectorAll('[name="feature"]');
const labels = { search: 'Search sources', ask: 'Ask the tutor', quiz: 'Generate quiz' };
let pending = false;
let learnerId = sessionStorage.getItem('rag-is-learner');
if (!learnerId) {
  learnerId = crypto.randomUUID();
  sessionStorage.setItem('rag-is-learner', learnerId);
}

function add(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

async function getJson(url, payload) {
  const response = await fetch(url, payload ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  } : undefined);
  const content = await response.json();
  if (!response.ok) throw new Error(content.error || 'Request failed.');
  return content;
}

async function refresh() {
  const button = byId('refresh');
  button.disabled = true;
  try {
    const status = await getJson('/api/status');
    byId('status').textContent = (status.library ? 'Library indexed' : 'Library unavailable')
      + ' · ' + (status.ai ? 'AI API reachable' : 'AI API unavailable');
    const selected = source.value;
    source.replaceChildren(new Option('All sources', ''));
    byId('materials').replaceChildren();
    byId('library-count').textContent = status.library
      ? status.sources.length + ' indexed materials' : 'Processed materials are unavailable.';
    for (const item of status.sources) {
      source.add(new Option(item.source, item.source));
      const entry = add(byId('materials'), 'li');
      const select = add(entry, 'button', item.source);
      select.type = 'button';
      select.addEventListener('click', () => {
        if (pending) return;
        tool.value = 'search';
        updateTool();
        source.value = item.source;
        query.focus();
      });
    }
    if (status.sources.some(item => item.source === selected)) source.value = selected;
  } catch {
    byId('status').textContent = 'Could not check services';
  } finally {
    button.disabled = false;
  }
}

function updateTool() {
  const mode = tool.value;
  const isQuiz = mode === 'quiz';
  byId('source-field').hidden = mode !== 'search';
  byId('ask-title').textContent = isQuiz ? 'Study notes' : 'Message NeuralLearn';
  query.maxLength = isQuiz ? 8000 : 2000;
  query.placeholder = isQuiz ? 'Paste an excerpt or your own notes…' : 'Message NeuralLearn…';
  submit.setAttribute('aria-label', labels[mode]);
  submit.title = labels[mode];
}

function showPassages(passages) {
  for (const hit of passages) {
    const item = add(results, 'article', null, 'panel');
    add(item, 'h2', hit.source);
    if (hit.pageStart != null) add(item, 'p', 'PDF pages ' + hit.pageStart + '–' + (hit.pageEnd ?? hit.pageStart));
    const excerpt = hit.content.trim();
    if (excerpt.length <= 650) add(item, 'p', excerpt, 'passage');
    else {
      add(item, 'p', excerpt.slice(0, 650) + '…', 'passage');
      const details = add(item, 'details');
      add(details, 'summary', 'Read full passage');
      add(details, 'p', excerpt, 'passage');
    }
  }
}

function showQuiz(parent, questions) {
  if (!questions?.length) return add(parent, 'p', 'No questions were returned.');
  questions.forEach((question, index) => {
    const item = add(parent, 'section');
    add(item, 'h3', (index + 1) + '. ' + question.question);
    if (Array.isArray(question.options)) {
      const options = add(item, 'ul');
      for (const option of question.options) add(options, 'li', option);
    }
    const answer = add(item, 'details');
    add(answer, 'summary', 'Reveal answer');
    add(answer, 'p', question.answer);
    if (question.explanation) add(answer, 'p', question.explanation);
  });
}

function showFeature(feature) {
  const section = add(results, 'section', null, 'panel');
  add(section, 'h2', feature.title || feature.type);
  const value = feature.content;
  if (feature.type === 'quiz') return showQuiz(section, value?.questions);
  if (feature.type === 'code') {
    add(section, 'pre', value?.code);
    return add(section, 'p', value?.code_explanation, 'passage');
  }
  if (feature.type === 'diagram') return add(section, 'pre', value?.mermaid || 'Diagram source unavailable.');
  return add(section, 'pre', JSON.stringify(value, null, 2));
}

function connectSetting(name) {
  const buttons = document.querySelectorAll(`[data-${name}]`);
  for (const button of buttons) {
    button.addEventListener('click', () => {
      byId(name).value = button.dataset[name];
      for (const option of buttons) {
        option.setAttribute('aria-pressed', String(option === button));
      }
    });
  }
}

async function searchSources(text) {
  const params = new URLSearchParams({ q: text, source: source.value });
  const { passages } = await getJson('/api/search?' + params);
  showPassages(passages);
  return passages.length
    ? passages.length + ' matching passages.'
    : 'No passages matched. Try a broader term.';
}

async function generateQuiz(text) {
  const quiz = await getJson('/api/quiz', { text, level: byId('level').value });
  const item = add(results, 'section', null, 'panel');
  add(item, 'h2', quiz.title || 'Knowledge check');
  showQuiz(item, quiz.questions);
  return 'Quiz ready.';
}

async function askTutor(text) {
  const options = {
    mode: byId('mode').value,
    depth: byId('depth').value,
    learning_level: byId('level').value,
  };
  for (const control of featureControls) options[control.value] = control.checked;
  const answer = await getJson('/api/ask', { query: text, user_id: learnerId, options });
  const item = add(results, 'article', null, 'panel');
  add(item, 'h2', 'Tutor response');
  add(item, 'div', answer.answer, 'passage').dir = 'auto';
  for (const feature of answer.feature_results || []) showFeature(feature);
  return answer.meta?.featureIssues
    ? 'Response ready. Some optional study tools did not finish.'
    : 'Response ready.';
}

const runTool = { search: searchSources, quiz: generateQuiz, ask: askTutor };

tool.addEventListener('change', updateTool);
byId('refresh').addEventListener('click', refresh);
const sidebarToggle = byId('sidebar-toggle');
function setSidebar(open) {
  document.body.classList.toggle('sidebar-closed', !open);
  sidebarToggle.setAttribute('aria-expanded', String(open));
}
setSidebar(!matchMedia('(max-width: 720px)').matches);
sidebarToggle.addEventListener('click', () => setSidebar(document.body.classList.contains('sidebar-closed')));
connectSetting('depth');
connectSetting('level');
query.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!pending) form.requestSubmit();
  }
});
document.querySelectorAll('[data-query]').forEach(button => button.addEventListener('click', () => {
  if (pending) return;
  tool.value = button.dataset.tool || 'search';
  updateTool();
  query.value = button.dataset.query;
  source.value = '';
  query.focus();
}));
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending) return;
  const text = query.value.trim();
  if (text.length < 2 || text.length > query.maxLength) {
    feedback.hidden = false;
    feedback.textContent = 'Enter text within the allowed length.';
    feedback.className = 'error';
    return;
  }
  const mode = tool.value;
  byId('hero').hidden = true;
  const message = byId('message');
  message.hidden = false;
  message.replaceChildren();
  add(message, 'div', text, 'user-message').dir = 'auto';
  feedback.hidden = false;
  pending = true;
  tool.disabled = true;
  submit.disabled = true;
  results.replaceChildren();
  feedback.className = '';
  feedback.textContent = mode === 'search' ? 'Searching indexed sources…' : 'Waiting for the AI backend…';
  try {
    feedback.textContent = await runTool[mode](text);
  } catch (error) {
    feedback.className = 'error';
    feedback.textContent = error.message;
  } finally {
    pending = false;
    tool.disabled = false;
    submit.disabled = false;
    query.focus({ preventScroll: true });
  }
});

updateTool();
refresh();

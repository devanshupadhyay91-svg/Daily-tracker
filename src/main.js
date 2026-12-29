import { createClient } from '@supabase/supabase-js';
import './style.css';

const app = document.querySelector('#app');
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const hasSupabaseConfig = Boolean(supabaseUrl && supabaseKey);
const supabase = hasSupabaseConfig ? createClient(supabaseUrl, supabaseKey) : null;

const weekdayTargets = { reasoning: 2, aptitude: 2, essays: 1, precis: 1, currentAffairs: 1 };
const weekendTargets = { reasoning: 4, aptitude: 4, essays: 2, precis: 2, currentAffairs: 0 };
const studyLabels = {
  reasoning: 'Reasoning topics',
  aptitude: 'Aptitude topics',
  essays: 'Essay',
  precis: 'Précis',
  currentAffairs: 'Current affairs',
};

let currentUser = null;
let selectedDate = todayString();
let entries = [];
let mentorUpdates = [];
let currentEntry = emptyEntry(selectedDate);

function todayString() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function emptyEntry(date) {
  return {
    entry_date: date,
    weight_kg: '',
    animation_minutes: 0,
    office_tasks: [],
    study: {},
    relationships: { mom: false, conversations: [false, false] },
  };
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function selectedTargets(date) {
  const day = new Date(`${date}T12:00:00`).getDay();
  return day === 0 || day === 6 ? weekendTargets : weekdayTargets;
}

function renderSetup() {
  app.innerHTML = `
    <main class="setup-shell">
      <div class="brand-mark">db</div>
      <p class="eyebrow">YOUR PERSONAL DAILY COMPANION</p>
      <h1>A little more balance,<br>one day at a time.</h1>
      <p class="setup-copy">Connect your private Supabase database to start tracking. Your data stays tied to your account.</p>
      <div class="setup-note">
        <strong>One-time setup needed</strong>
        <span>Add the Supabase project URL and publishable key to <code>.env.local</code>, then follow the setup steps in the README.</span>
      </div>
    </main>`;
}

function renderAuth() {
  app.innerHTML = `
    <main class="setup-shell auth-shell">
      <div class="brand-mark">db</div>
      <p class="eyebrow">YOUR PRIVATE SPACE</p>
      <h1>Welcome back.</h1>
      <p class="setup-copy">Sign in to pick up where you left off. Your tracker is just for you.</p>
      <form id="auth-form" class="auth-form">
        <label>Email address<input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" minlength="6" required placeholder="At least 6 characters"></label>
        <button class="button button-primary" type="submit" id="auth-submit">Sign in</button>
        <button class="text-button" type="button" id="auth-toggle">Create an account</button>
        <p id="auth-message" class="form-message" role="status"></p>
      </form>
    </main>`;
  let isSignUp = false;
  const toggle = document.querySelector('#auth-toggle');
  toggle.addEventListener('click', () => {
    isSignUp = !isSignUp;
    document.querySelector('#auth-submit').textContent = isSignUp ? 'Create account' : 'Sign in';
    toggle.textContent = isSignUp ? 'I already have an account' : 'Create an account';
    document.querySelector('[name="password"]').autocomplete = isSignUp ? 'new-password' : 'current-password';
  });
  document.querySelector('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const button = document.querySelector('#auth-submit');
    const message = document.querySelector('#auth-message');
    button.disabled = true;
    message.textContent = '';
    try {
      const credentials = { email: form.get('email'), password: form.get('password') };
      const result = isSignUp
        ? await supabase.auth.signUp(credentials)
        : await supabase.auth.signInWithPassword(credentials);
      if (result.error) throw result.error;
      if (isSignUp && !result.data.session) {
        message.textContent = 'Check your email to confirm your account, then sign in.';
        button.disabled = false;
        return;
      }
      currentUser = result.data.user;
      await loadDashboard();
    } catch (error) {
      message.textContent = error.message || 'Could not sign in. Please try again.';
      button.disabled = false;
    }
  });
}

function getWeekStart(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  const dayFromMonday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - dayFromMonday);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addCalendarDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(dateString) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function weeklyAverages() {
  const weeks = new Map();
  for (const entry of entries) {
    const weight = Number(entry.weight_kg);
    if (!Number.isFinite(weight) || weight <= 0) continue;
    const start = getWeekStart(entry.entry_date);
    const values = weeks.get(start) || [];
    values.push(weight);
    weeks.set(start, values);
  }
  return [...weeks.entries()]
    .map(([start, values]) => ({ start, average: values.reduce((sum, value) => sum + value, 0) / values.length }))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(-8);
}

function weightSummary(averages) {
  if (!averages.length) return { text: 'Add your first weight to see your weekly trend.', tone: 'neutral' };
  if (averages.length < 2) return { text: 'Log another week to see which way your average is moving.', tone: 'neutral' };
  const latest = averages[averages.length - 1].average;
  const previous = averages[averages.length - 2].average;
  const difference = latest - previous;
  if (Math.abs(difference) < 0.05) return { text: 'Your latest weekly average is about the same.', tone: 'neutral' };
  return difference < 0
    ? { text: `Down ${Math.abs(difference).toFixed(1)} kg from the previous logged week.`, tone: 'good' }
    : { text: `Up ${difference.toFixed(1)} kg from the previous logged week.`, tone: 'warm' };
}

function chartMarkup(averages) {
  if (!averages.length) return '<div class="chart-empty">Your weekly averages will show up here.</div>';
  const width = 620;
  const height = 190;
  const pad = { top: 20, right: 24, bottom: 32, left: 44 };
  const values = averages.map((week) => week.average);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1);
  const points = averages.map((week, index) => {
    const x = averages.length === 1 ? width / 2 : pad.left + index * (width - pad.left - pad.right) / (averages.length - 1);
    const y = pad.top + (max - week.average) * (height - pad.top - pad.bottom) / range;
    return { x, y, ...week };
  });
  const polyline = points.map((point) => `${point.x},${point.y}`).join(' ');
  const grid = [0, 0.5, 1].map((fraction) => {
    const y = pad.top + fraction * (height - pad.top - pad.bottom);
    const value = (max - fraction * range).toFixed(1);
    return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="chart-grid"/><text x="0" y="${y + 4}" class="chart-label">${value}</text>`;
  }).join('');
  const dots = points.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="5" class="chart-dot"><title>${point.start}: ${point.average.toFixed(1)} kg</title></circle>`).join('');
  const labels = points.map((point) => `<text x="${point.x}" y="${height - 5}" text-anchor="middle" class="chart-label">${new Date(`${point.start}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>`).join('');
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Weekly average weight chart">${grid}<polyline points="${polyline}" class="chart-line"/>${dots}${labels}</svg>`;
}

function checklistItem(item, index, group) {
  const checked = Boolean(item.done);
  return `<div class="task-row ${checked ? 'is-done' : ''}">
    <label class="check-label"><input type="checkbox" data-group="${group}" data-index="${index}" ${checked ? 'checked' : ''}><span class="custom-check" aria-hidden="true"></span></label>
    <input class="task-title" aria-label="Task name" data-task-title="${index}" value="${escapeHtml(item.title)}" placeholder="Add a task for today">
    <button class="remove-task" type="button" data-remove-task="${index}" aria-label="Remove task">&times;</button>
  </div>`;
}

function studyChecks(targets, study) {
  return Object.entries(targets).map(([category, target]) => {
    if (!target) return '';
    const done = Array.isArray(study[category]) ? study[category] : [];
    const checks = Array.from({ length: target }, (_, index) => {
      const checked = Boolean(done[index]);
      return `<label class="unit-check ${checked ? 'is-done' : ''}" title="${studyLabels[category]} ${index + 1}">
        <input type="checkbox" data-study="${category}" data-unit="${index}" ${checked ? 'checked' : ''}>
        <span>${index + 1}</span>
      </label>`;
    }).join('');
    const completed = done.filter(Boolean).length;
    return `<div class="target-row">
      <div class="target-heading"><span>${studyLabels[category]}</span><strong>${completed} <small>/ ${target}</small></strong></div>
      <div class="unit-list">${checks}</div>
    </div>`;
  }).join('');
}

function renderDashboard() {
  const averages = weeklyAverages();
  const summary = weightSummary(averages);
  const targets = selectedTargets(selectedDate);
  const dateLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const officeTasks = Array.isArray(currentEntry.office_tasks) ? currentEntry.office_tasks : [];
  const study = currentEntry.study || {};
  const relationships = currentEntry.relationships || {};
  const conversations = Array.isArray(relationships.conversations) ? relationships.conversations : [false, false];
  const totalUnits = Object.values(targets).reduce((sum, count) => sum + count, 0) + 1 + officeTasks.length + 3;
  const completeUnits = Object.entries(targets).reduce((sum, [key]) => sum + (study[key] || []).filter(Boolean).length, 0)
    + (Number(currentEntry.animation_minutes) >= 60 ? 1 : 0)
    + officeTasks.filter((task) => task.done).length
    + (relationships.mom ? 1 : 0)
    + conversations.filter(Boolean).length;
  const progress = totalUnits ? Math.round((completeUnits / totalUnits) * 100) : 0;
  const latestMentorUpdate = mentorUpdates[0] || null;
  const nextMentorDate = latestMentorUpdate ? addCalendarDays(latestMentorUpdate.sent_on, 2) : null;
  const mentorIsDue = nextMentorDate && nextMentorDate <= todayString();
  const mentorStatus = latestMentorUpdate
    ? mentorIsDue
      ? `Update due${nextMentorDate < todayString() ? ` (since ${formatDate(nextMentorDate)})` : ' today'}`
      : `Next update by ${formatDate(nextMentorDate)}`
    : 'Your first update starts the 2-day cycle';

  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="Daily Balance home"><span class="brand-mark small">db</span><span>daily balance</span></a>
        <div class="topbar-right"><button class="text-button snapshot-link" id="open-snapshot">Daily snapshot</button><span class="private-badge"><span></span> Private to you</span><button class="text-button signout" id="signout">Sign out</button></div>
      </header>
      <main>
        <section class="welcome-row">
          <div><p class="eyebrow">${escapeHtml(dateLabel)}</p><h1>Make today count,<br><em>in your own way.</em></h1></div>
          <div class="date-picker"><label for="entry-date">Looking at</label><input id="entry-date" type="date" value="${selectedDate}" max="${todayString()}"></div>
        </section>
        <section class="progress-banner">
          <div class="progress-copy"><span class="eyebrow">TODAY AT A GLANCE</span><strong>${completeUnits} <span>/ ${totalUnits} steps done</span></strong><p>A gentle check-in, not a scorecard.</p></div>
          <div class="progress-track" role="progressbar" aria-label="Daily steps completed" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><span style="width:${progress}%"></span></div>
          <strong class="progress-percent">${progress}%</strong>
        </section>
        <div class="dashboard-grid">
          <section class="card weight-card">
            <div class="card-heading"><div><p class="eyebrow">HEALTH</p><h2>Weight, at a glance</h2></div><span class="icon-bubble peach">↘</span></div>
            <label class="field-label" for="weight">Today's weight <span>kg</span></label>
            <div class="weight-input-wrap"><input id="weight" type="number" min="1" max="500" step="0.1" value="${escapeHtml(currentEntry.weight_kg ?? '')}" placeholder="e.g. 72.5"><span>kg</span></div>
            <div class="average-callout"><div><span class="eyebrow">LATEST WEEKLY AVERAGE</span><strong>${averages.length ? `${averages[averages.length - 1].average.toFixed(1)} <small>kg</small>` : '—'}</strong></div><p class="${summary.tone}">${escapeHtml(summary.text)}</p></div>
            <div class="chart-heading"><span>Weekly average</span><span>Weeks start Monday</span></div>
            <div class="weight-chart">${chartMarkup(averages)}</div>
            <p class="helper-text">Average is based only on days you logged a weight.</p>
          </section>
          <section class="card animation-card">
            <div class="card-heading"><div><p class="eyebrow">HAPPINESS · CREATIVE TIME</p><h2>Make room for animation</h2></div><span class="icon-bubble lilac">✳</span></div>
            <p class="section-description">A little time with your script can keep the spark alive.</p>
            <label class="field-label" for="animation-minutes">Minutes spent today <span>target: 60 min</span></label>
            <div class="minutes-input-wrap"><input id="animation-minutes" type="number" min="0" max="1440" step="5" value="${Number(currentEntry.animation_minutes) || 0}"><span>min</span></div>
            <div class="mini-progress"><span style="width:${Math.min(100, Number(currentEntry.animation_minutes) / 60 * 100)}%"></span></div>
            <p class="target-status">${Number(currentEntry.animation_minutes) >= 60 ? 'Daily target reached — lovely work.' : `${Math.max(0, 60 - Number(currentEntry.animation_minutes))} more minutes to reach today's target`}</p>
            <div class="soft-note">Progress counts the time you actually spent, not just a yes or no.</div>
          </section>
          <section class="card study-card">
            <div class="card-heading"><div><p class="eyebrow">RBI GRADE B PREP</p><h2>Your study plan</h2></div><span class="day-tag">${targets === weekendTargets ? 'WEEKEND' : 'WEEKDAY'}</span></div>
            <p class="section-description">Tap each numbered chip as you finish. Targets adjust for the day.</p>
            <div class="target-list">${studyChecks(targets, study)}</div>
            <p class="helper-text">Expected target and completed count are shown for every category.</p>
          </section>
          <section class="card office-card">
            <div class="card-heading"><div><p class="eyebrow">OFFICE WORK</p><h2>What needs your attention?</h2></div><span class="icon-bubble mint">✓</span></div>
            <p class="section-description">Add today's tasks, then check them off as you go.</p>
            <div class="office-list">${officeTasks.map((task, index) => checklistItem(task, index, 'office')).join('')}</div>
            <button type="button" class="add-task" id="add-task"><span>+</span> Add a task</button>
            <p class="office-summary">${officeTasks.filter((task) => task.done).length} of ${officeTasks.length} tasks completed</p>
            <div class="mentor-update ${mentorIsDue ? 'mentor-due' : ''}">
              <div class="mentor-heading"><div><p class="eyebrow">EVERY 2 DAYS</p><strong>Update your mentor</strong></div><span class="mentor-status">${escapeHtml(mentorStatus)}</span></div>
              <label class="sr-only" for="mentor-notes">Summary of work done since the last mentor update</label>
              <textarea id="mentor-notes" maxlength="2000" placeholder="What have you worked on since your last update?">${escapeHtml(latestMentorUpdate?.work_summary || '')}</textarea>
              <div class="mentor-actions"><span>${latestMentorUpdate ? `Last sent ${formatDate(latestMentorUpdate.sent_on)}` : 'Write a short progress summary'}</span><button type="button" class="button button-secondary" id="send-mentor-update">Mark update sent</button></div>
              <p id="mentor-status-message" class="mentor-message" role="status"></p>
            </div>
          </section>
          <section class="card relationship-card">
            <div class="card-heading"><div><p class="eyebrow">RELATIONSHIPS</p><h2>Small moments matter</h2></div><span class="icon-bubble rose">♡</span></div>
            <div class="relationship-item">
              <div><strong>Talk with Mom</strong><span>Did you connect today?</span></div>
              <label class="switch"><input id="mom-check" type="checkbox" ${relationships.mom ? 'checked' : ''}><span class="switch-track"></span><span class="sr-only">Talked with Mom</span></label>
            </div>
            <div class="relationship-divider"></div>
            <div class="relationship-item conversation-item">
              <div><strong>Start a conversation at work</strong><span>Two small hellos, at your pace.</span></div>
              <strong class="count-display">${conversations.filter(Boolean).length}<small> / 2</small></strong>
            </div>
            <div class="conversation-checks">${conversations.map((checked, index) => `<label class="conversation-check ${checked ? 'is-done' : ''}"><input type="checkbox" data-conversation="${index}" ${checked ? 'checked' : ''}><span class="custom-check"></span><span>Conversation ${index + 1}</span></label>`).join('')}</div>
          </section>
        </div>
        <footer class="save-bar"><p id="save-status" role="status">Your changes are saved when you choose Save day.</p><button id="save-day" class="button button-primary"><span>Save day</span><span aria-hidden="true">→</span></button></footer>
      </main>
    </div>`;
  bindDashboardEvents();
}

function renderSnapshot() {
  const targets = selectedTargets(selectedDate);
  const study = currentEntry.study || {};
  const tasks = Array.isArray(currentEntry.office_tasks) ? currentEntry.office_tasks : [];
  const relationships = currentEntry.relationships || {};
  const conversations = Array.isArray(relationships.conversations) ? relationships.conversations : [false, false];
  const dateLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const studyRows = Object.entries(targets).filter(([, target]) => target > 0).map(([category, target]) => {
    const completed = (Array.isArray(study[category]) ? study[category] : []).filter(Boolean).length;
    return `<div class="snapshot-row"><span>${studyLabels[category]}</span><strong>${completed} / ${target}</strong></div>`;
  }).join('');
  const tasksMarkup = tasks.length
    ? tasks.map((task) => `<li class="${task.done ? 'snapshot-done' : ''}"><span class="snapshot-task-check">${task.done ? '✓' : '○'}</span><span>${escapeHtml(task.title || 'Untitled task')}</span><strong>${task.done ? 'Done' : 'To do'}</strong></li>`).join('')
    : '<li class="snapshot-empty">No office tasks added for this day.</li>';
  const weight = currentEntry.weight_kg ? `${escapeHtml(currentEntry.weight_kg)} kg` : 'Not logged';
  const animation = `${Number(currentEntry.animation_minutes) || 0} / 60 min`;
  const mentor = mentorUpdates[0];
  const snapshotCompleted = completeSnapshotCount(targets, study, tasks, relationships, conversations);
  const snapshotTotal = Object.values(targets).reduce((sum, count) => sum + count, 0) + 1 + tasks.length + 3;
  app.innerHTML = `
    <main class="snapshot-shell">
      <header class="snapshot-toolbar no-print"><button class="button button-secondary" id="back-to-tracker">← Back to tracker</button><button class="button button-primary" id="print-snapshot">Print / Save PDF</button></header>
      <article class="daily-snapshot">
        <header class="snapshot-header"><div><span class="brand-mark small">db</span><p class="eyebrow">DAILY BALANCE · DAILY SNAPSHOT</p><h1>${escapeHtml(dateLabel)}</h1></div><span class="snapshot-progress">${snapshotCompleted} / ${snapshotTotal} steps done</span></header>
        <section class="snapshot-section"><h2>Health & creative time</h2><div class="snapshot-row"><span>Weight</span><strong>${weight}</strong></div><div class="snapshot-row"><span>Animation script</span><strong>${animation}</strong></div></section>
        <section class="snapshot-section"><h2>RBI Grade B preparation <small>${targets === weekendTargets ? 'Weekend targets' : 'Weekday targets'}</small></h2>${studyRows}</section>
        <section class="snapshot-section"><h2>Office work <small>${tasks.filter((task) => task.done).length} of ${tasks.length} done</small></h2><ul class="snapshot-tasks">${tasksMarkup}</ul></section>
        <section class="snapshot-section"><h2>Relationships</h2><div class="snapshot-row"><span>Talked with Mom</span><strong>${relationships.mom ? 'Yes' : 'Not yet'}</strong></div><div class="snapshot-row"><span>Started conversations at work</span><strong>${conversations.filter(Boolean).length} / 2</strong></div></section>
        <section class="snapshot-section mentor-snapshot"><h2>Mentor update</h2><div class="snapshot-row"><span>Latest update</span><strong>${mentor ? `Sent ${formatDate(mentor.sent_on)}` : 'Not recorded yet'}</strong></div>${mentor?.work_summary ? `<p>${escapeHtml(mentor.work_summary)}</p>` : ''}</section>
        <p class="snapshot-footnote">A check-in for reflection, not a scorecard.</p>
      </article>
    </main>`;
  document.querySelector('#back-to-tracker').addEventListener('click', renderDashboard);
  document.querySelector('#print-snapshot').addEventListener('click', () => window.print());
}

function completeSnapshotCount(targets, study, tasks, relationships, conversations) {
  return Object.entries(targets).reduce((sum, [category]) => sum + (study[category] || []).filter(Boolean).length, 0)
    + (Number(currentEntry.animation_minutes) >= 60 ? 1 : 0)
    + tasks.filter((task) => task.done).length
    + (relationships.mom ? 1 : 0)
    + conversations.filter(Boolean).length;
}

function refreshDailyProgress() {
  const targets = selectedTargets(selectedDate);
  const study = currentEntry.study || {};
  const relationships = currentEntry.relationships || {};
  const tasks = Array.isArray(currentEntry.office_tasks) ? currentEntry.office_tasks : [];
  const conversations = Array.isArray(relationships.conversations) ? relationships.conversations : [];
  const total = Object.values(targets).reduce((sum, count) => sum + count, 0) + 1 + tasks.length + 3;
  const complete = Object.entries(targets).reduce((sum, [key]) => sum + (study[key] || []).filter(Boolean).length, 0)
    + (Number(currentEntry.animation_minutes) >= 60 ? 1 : 0)
    + tasks.filter((task) => task.done).length
    + (relationships.mom ? 1 : 0)
    + conversations.filter(Boolean).length;
  const percentage = total ? Math.round((complete / total) * 100) : 0;
  const progressBar = document.querySelector('.progress-track');
  progressBar.setAttribute('aria-valuenow', String(percentage));
  progressBar.querySelector('span').style.width = `${percentage}%`;
  document.querySelector('.progress-copy strong').innerHTML = `${complete} <span>/ ${total} steps done</span>`;
  document.querySelector('.progress-percent').textContent = `${percentage}%`;
}

function bindDashboardEvents() {
  document.querySelector('#entry-date').addEventListener('change', async (event) => {
    selectedDate = event.target.value;
    await loadSelectedDay();
  });
  document.querySelector('#signout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      setSaveStatus(error.message, true);
      return;
    }
    currentUser = null;
    renderAuth();
  });
  document.querySelector('#open-snapshot').addEventListener('click', renderSnapshot);
  document.querySelector('#send-mentor-update').addEventListener('click', saveMentorUpdate);
  document.querySelector('#weight').addEventListener('input', (event) => {
    currentEntry.weight_kg = event.target.value;
  });
  document.querySelector('#animation-minutes').addEventListener('input', (event) => {
    currentEntry.animation_minutes = Math.max(0, Number(event.target.value) || 0);
    const percent = Math.min(100, currentEntry.animation_minutes / 60 * 100);
    document.querySelector('.mini-progress span').style.width = `${percent}%`;
    document.querySelector('.target-status').textContent = percent >= 100
      ? 'Daily target reached — lovely work.'
      : `${Math.max(0, 60 - currentEntry.animation_minutes)} more minutes to reach today's target`;
    refreshDailyProgress();
  });
  document.querySelector('#add-task').addEventListener('click', () => {
    currentEntry.office_tasks.push({ title: '', done: false });
    renderDashboard();
    const inputs = document.querySelectorAll('[data-task-title]');
    inputs[inputs.length - 1].focus();
  });
  document.querySelectorAll('[data-task-title]').forEach((input) => {
    input.addEventListener('input', () => {
      currentEntry.office_tasks[Number(input.dataset.taskTitle)].title = input.value;
    });
  });
  document.querySelectorAll('[data-group="office"]').forEach((input) => {
    input.addEventListener('change', () => {
      currentEntry.office_tasks[Number(input.dataset.index)].done = input.checked;
      renderDashboard();
    });
  });
  document.querySelectorAll('[data-remove-task]').forEach((button) => {
    button.addEventListener('click', () => {
      currentEntry.office_tasks.splice(Number(button.dataset.removeTask), 1);
      renderDashboard();
    });
  });
  document.querySelectorAll('[data-study]').forEach((input) => {
    input.addEventListener('change', () => {
      const category = input.dataset.study;
      const unit = Number(input.dataset.unit);
      const done = Array.isArray(currentEntry.study[category]) ? currentEntry.study[category] : [];
      done[unit] = input.checked;
      currentEntry.study[category] = done;
      renderDashboard();
    });
  });
  document.querySelector('#mom-check').addEventListener('change', (event) => {
    currentEntry.relationships = { ...currentEntry.relationships, mom: event.target.checked };
    renderDashboard();
  });
  document.querySelectorAll('[data-conversation]').forEach((input) => {
    input.addEventListener('change', () => {
      const conversations = [...(currentEntry.relationships.conversations || [false, false])];
      conversations[Number(input.dataset.conversation)] = input.checked;
      currentEntry.relationships = { ...currentEntry.relationships, conversations };
      renderDashboard();
    });
  });
  document.querySelector('#save-day').addEventListener('click', saveDay);
}

async function saveMentorUpdate() {
  const button = document.querySelector('#send-mentor-update');
  const message = document.querySelector('#mentor-status-message');
  const workSummary = document.querySelector('#mentor-notes').value.trim();
  if (!workSummary) {
    message.textContent = 'Add a short summary of the work you are updating your mentor about.';
    message.classList.add('error-text');
    return;
  }
  button.disabled = true;
  message.textContent = 'Saving update…';
  message.classList.remove('error-text');
  try {
    const { data, error } = await supabase.from('mentor_updates')
      .insert({ user_id: currentUser.id, sent_on: todayString(), work_summary: workSummary })
      .select('id, sent_on, work_summary, created_at')
      .single();
    if (error) throw error;
    mentorUpdates.unshift(data);
    renderDashboard();
    const status = document.querySelector('#mentor-status-message');
    status.textContent = 'Mentor update recorded. Your next check-in is due in 2 days.';
  } catch (error) {
    message.textContent = `Could not save update: ${error.message || 'Please try again.'}`;
    message.classList.add('error-text');
    button.disabled = false;
  }
}

function setSaveStatus(message, isError = false) {
  const status = document.querySelector('#save-status');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('error-text', isError);
}

async function loadSelectedDay() {
  const existing = entries.find((entry) => entry.entry_date === selectedDate);
  currentEntry = existing ? { ...emptyEntry(selectedDate), ...existing } : emptyEntry(selectedDate);
  renderDashboard();
}

async function saveDay() {
  const button = document.querySelector('#save-day');
  button.disabled = true;
  setSaveStatus('Saving your day…');
  const minutes = Number(currentEntry.animation_minutes) || 0;
  if (minutes < 0 || minutes > 1440) {
    setSaveStatus('Enter animation time between 0 and 1,440 minutes.', true);
    button.disabled = false;
    return;
  }
  const weight = currentEntry.weight_kg === '' ? null : Number(currentEntry.weight_kg);
  if (weight !== null && (!Number.isFinite(weight) || weight <= 0 || weight > 500)) {
    setSaveStatus('Enter a weight between 1 and 500 kg, or leave it blank.', true);
    button.disabled = false;
    return;
  }
  const payload = {
    user_id: currentUser.id,
    entry_date: selectedDate,
    weight_kg: weight,
    animation_minutes: Math.max(0, Number(currentEntry.animation_minutes) || 0),
    office_tasks: currentEntry.office_tasks,
    study: currentEntry.study,
    relationships: currentEntry.relationships,
    updated_at: new Date().toISOString(),
  };
  try {
    const { data, error } = await supabase.from('daily_entries')
      .upsert(payload, { onConflict: 'user_id,entry_date' })
      .select()
      .single();
    if (error) throw error;
    const index = entries.findIndex((entry) => entry.entry_date === selectedDate);
    if (index >= 0) entries[index] = data;
    else entries.push(data);
    currentEntry = { ...emptyEntry(selectedDate), ...data };
    renderDashboard();
    setSaveStatus('Saved. You can update this day any time.');
  } catch (error) {
    setSaveStatus(`Could not save: ${error.message || 'Please try again.'}`, true);
    button.disabled = false;
  }
}

async function loadDashboard() {
  app.innerHTML = '<main class="loading-shell"><div class="brand-mark">db</div><p>Opening your tracker…</p></main>';
  const { data, error } = await supabase.from('daily_entries')
    .select('entry_date, weight_kg, animation_minutes, office_tasks, study, relationships')
    .order('entry_date', { ascending: true });
  if (error) {
    app.innerHTML = `<main class="setup-shell"><div class="brand-mark">db</div><h1>Almost there.</h1><p class="setup-copy">We couldn't load your entries: ${escapeHtml(error.message)}. Confirm that you ran the Supabase schema setup.</p><button id="retry-load" class="button button-primary">Try again</button></main>`;
    document.querySelector('#retry-load').addEventListener('click', loadDashboard);
    return;
  }
  entries = data || [];
  const mentorResult = await supabase.from('mentor_updates')
    .select('id, sent_on, work_summary, created_at')
    .order('sent_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (mentorResult.error) {
    app.innerHTML = `<main class="setup-shell"><div class="brand-mark">db</div><h1>One setup step left.</h1><p class="setup-copy">Daily entries loaded, but mentor updates are not available yet: ${escapeHtml(mentorResult.error.message)}. Run the mentor update migration in the README, then reload.</p></main>`;
    return;
  }
  mentorUpdates = mentorResult.data || [];
  await loadSelectedDay();
}

async function start() {
  if (!hasSupabaseConfig) {
    renderSetup();
    return;
  }
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    app.innerHTML = `<main class="setup-shell"><h1>Could not connect.</h1><p class="setup-copy">${escapeHtml(error.message)}</p></main>`;
    return;
  }
  currentUser = data.session?.user || null;
  if (currentUser) await loadDashboard();
  else renderAuth();
  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    if (!currentUser) renderAuth();
  });
}

start();

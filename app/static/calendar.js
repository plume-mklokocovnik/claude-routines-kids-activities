/* The calendar view: a month grid of events with a toggle per swipe category.

   It only reads the data it is given. It never fetches, never changes a decision
   and never touches stored data. The month, the selected day and the filters are
   remembered through UiState under the key 'calendar'.

   CalendarView.init({ root, openDetails }) once, then CalendarView.render(data)
   on every data change and whenever the view is shown. The pure helpers
   (buildMonth, collect, visibleByDay, loadState) are exported for tests. */
(function (root) {
  'use strict';

  const STATE_KEY = 'calendar';
  const CATEGORIES = ['undecided', 'interested', 'maybe', 'rejected'];
  const LABELS = {
    undecided: 'Neodločeno', interested: 'Zanima nas', maybe: 'Mogoče', rejected: 'Zavrnjeno',
  };
  const DEFAULT_FILTERS = { undecided: true, interested: true, maybe: true, rejected: false };
  const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust',
    'september', 'oktober', 'november', 'december'];
  const WEEKDAYS = ['Pon', 'Tor', 'Sre', 'Čet', 'Pet', 'Sob', 'Ned'];
  const WEEKDAYS_LONG = ['ponedeljek', 'torek', 'sreda', 'četrtek', 'petek', 'sobota', 'nedelja'];
  const MAX_DOTS = 3;
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
  const ISO_MONTH = /^\d{4}-\d{2}$/;

  const pad = (n) => String(n).padStart(2, '0');

  function validDay(value) {
    if (typeof value !== 'string' || !ISO_DAY.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function validMonth(value) {
    if (typeof value !== 'string' || !ISO_MONTH.test(value)) return false;
    const month = Number(value.slice(5));
    return month >= 1 && month <= 12;
  }

  function todayIso() {
    if (root.Days && typeof root.Days.today === 'function') return root.Days.today();
    const fields = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Ljubljana', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date()).forEach((part) => { fields[part.type] = part.value; });
    return `${fields.year}-${fields.month}-${fields.day}`;
  }

  // The weeks of one month, Monday first. Each week has seven cells and the
  // cells outside the month are marked so the grid stays rectangular.
  // `month` is 1 to 12.
  function buildMonth(year, month) {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const total = Math.ceil((lead + length) / 7) * 7;
    const weeks = [];
    for (let i = 0; i < total; i += 1) {
      const date = new Date(Date.UTC(year, month - 1, 1 - lead + i));
      const cell = {
        iso: date.toISOString().slice(0, 10),
        day: date.getUTCDate(),
        inMonth: date.getUTCMonth() === month - 1,
      };
      if (i % 7 === 0) weeks.push([]);
      weeks[weeks.length - 1].push(cell);
    }
    return weeks;
  }

  // Every dated card as { card, category, day }. Cards without a usable
  // day_iso are skipped. Cards from the deck are the category 'undecided'.
  function collect(data) {
    const items = [];
    const add = (cards, category) => {
      (Array.isArray(cards) ? cards : []).forEach((card) => {
        if (card && validDay(card.day_iso)) items.push({ card, category, day: card.day_iso });
      });
    };
    const groups = (data && data.groups) || {};
    add(data && data.deck, 'undecided');
    add(groups.interested, 'interested');
    add(groups.maybe, 'maybe');
    add(groups.rejected, 'rejected');
    return items;
  }

  function timeKey(card) {
    return card.time && card.time !== '?' ? card.time : '99:99';
  }

  // The items the filters allow, by day, each day sorted by time then title.
  function visibleByDay(data, filters) {
    const byDay = {};
    collect(data).forEach((item) => {
      if (!filters || !filters[item.category]) return;
      (byDay[item.day] = byDay[item.day] || []).push(item);
    });
    Object.keys(byDay).forEach((day) => {
      byDay[day].sort((a, b) => timeKey(a.card).localeCompare(timeKey(b.card))
        || String(a.card.title || '').localeCompare(String(b.card.title || ''), 'sl'));
    });
    return byDay;
  }

  function defaultState(today) {
    return { filters: Object.assign({}, DEFAULT_FILTERS), month: today.slice(0, 7), day: '' };
  }

  // Whatever was saved, checked field by field. Anything wrong falls back.
  function loadState(saved, today) {
    const state = defaultState(today);
    if (!saved || typeof saved !== 'object') return state;
    if (saved.filters && typeof saved.filters === 'object') {
      CATEGORIES.forEach((name) => {
        if (typeof saved.filters[name] === 'boolean') state.filters[name] = saved.filters[name];
      });
    }
    if (validMonth(saved.month)) state.month = saved.month;
    if (validDay(saved.day)) state.day = saved.day;
    return state;
  }

  function shiftMonth(month, delta) {
    const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + delta, 1));
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
  }

  function dayLabel(iso) {
    const date = new Date(`${iso}T00:00:00Z`);
    const weekday = WEEKDAYS_LONG[(date.getUTCDay() + 6) % 7];
    return `${weekday[0].toUpperCase()}${weekday.slice(1)}, ${date.getUTCDate()}. ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  }

  function eventsWord(n) {
    const last = n % 100;
    if (last === 1) return `${n} dogodek`;
    if (last === 2) return `${n} dogodka`;
    if (last === 3 || last === 4) return `${n} dogodki`;
    return `${n} dogodkov`;
  }

  const api = {
    CATEGORIES, LABELS, DEFAULT_FILTERS, buildMonth, collect, visibleByDay, loadState,
    shiftMonth, validDay, validMonth,
  };

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    return;
  }

  // --- browser part ---------------------------------------------------------

  const view = { root: null, openDetails: null, data: null, state: null, parts: null };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function save() {
    if (root.UiState) root.UiState.set(STATE_KEY, view.state);
  }

  function build() {
    const parts = {};
    const box = make('div', 'cal');

    const nav = make('div', 'cal-nav');
    parts.prev = make('button', 'cal-step', '‹');
    parts.prev.type = 'button';
    parts.prev.setAttribute('aria-label', 'Prejšnji mesec');
    parts.title = make('h2', 'cal-title');
    parts.title.setAttribute('aria-live', 'polite');
    parts.today = make('button', 'bar-btn cal-today', 'Danes');
    parts.today.type = 'button';
    parts.next = make('button', 'cal-step', '›');
    parts.next.type = 'button';
    parts.next.setAttribute('aria-label', 'Naslednji mesec');
    nav.append(parts.prev, parts.title, parts.today, parts.next);

    parts.filters = make('div', 'chip-row cal-filters');
    parts.filters.setAttribute('role', 'group');
    parts.filters.setAttribute('aria-label', 'Kategorije');
    parts.chips = {};
    CATEGORIES.forEach((name) => {
      const chip = make('button', `fchip cal-chip cal-chip-${name}`);
      chip.type = 'button';
      chip.dataset.cat = name;
      chip.append(make('span', 'cal-dot'), document.createTextNode(LABELS[name]));
      chip.querySelector('.cal-dot').dataset.cat = name;
      parts.chips[name] = chip;
      parts.filters.append(chip);
    });

    const head = make('div', 'cal-week cal-heads');
    head.setAttribute('aria-hidden', 'true');
    WEEKDAYS.forEach((name) => head.append(make('span', 'cal-head', name)));
    parts.grid = make('div', 'cal-grid');
    parts.grid.setAttribute('role', 'group');

    parts.list = make('div', 'cal-list');
    parts.list.setAttribute('aria-live', 'polite');

    const scroll = make('div', 'cal-scroll');
    scroll.append(parts.filters, head, parts.grid, parts.list);
    box.append(nav, scroll);
    view.root.replaceChildren(box);
    view.parts = parts;

    parts.prev.addEventListener('click', () => go(-1));
    parts.next.addEventListener('click', () => go(1));
    parts.today.addEventListener('click', () => {
      const today = todayIso();
      view.state.month = today.slice(0, 7);
      view.state.day = today;
      save();
      paint();
    });
    parts.filters.addEventListener('click', (event) => {
      const chip = event.target.closest('.cal-chip');
      if (!chip) return;
      view.state.filters[chip.dataset.cat] = !view.state.filters[chip.dataset.cat];
      save();
      paint();
    });
    parts.grid.addEventListener('click', (event) => {
      const cell = event.target.closest('.cal-day');
      if (!cell) return;
      view.state.day = view.state.day === cell.dataset.iso ? '' : cell.dataset.iso;
      save();
      paint();
      const again = parts.grid.querySelector(`.cal-day[data-iso="${cell.dataset.iso}"]`);
      if (again) again.focus({ preventScroll: true });
    });
    parts.list.addEventListener('click', (event) => {
      const button = event.target.closest('.cal-event');
      if (!button || !view.openDetails) return;
      const item = button.calItem;
      if (item) view.openDetails(item.card, button);
    });
  }

  function go(delta) {
    view.state.month = shiftMonth(view.state.month, delta);
    save();
    paint();
  }

  function paint() {
    const { parts, state } = view;
    if (!parts) return;
    const today = todayIso();
    const year = Number(state.month.slice(0, 4));
    const month = Number(state.month.slice(5));
    const byDay = visibleByDay(view.data, state.filters);

    parts.title.textContent = `${MONTHS[month - 1][0].toUpperCase()}${MONTHS[month - 1].slice(1)} ${year}`;
    CATEGORIES.forEach((name) => {
      parts.chips[name].setAttribute('aria-pressed', state.filters[name] ? 'true' : 'false');
    });

    const cells = [];
    buildMonth(year, month).forEach((week) => {
      week.forEach((cell) => {
        const items = byDay[cell.iso] || [];
        const button = make('button', 'cal-day');
        button.type = 'button';
        button.dataset.iso = cell.iso;
        if (!cell.inMonth) button.classList.add('is-outside');
        if (cell.iso === today) button.classList.add('is-today');
        if (cell.iso === state.day) button.classList.add('is-selected');
        button.setAttribute('aria-pressed', cell.iso === state.day ? 'true' : 'false');
        const when = dayLabel(cell.iso);
        button.setAttribute('aria-label', items.length
          ? `${when}${cell.iso === today ? ', danes' : ''}, ${eventsWord(items.length)}`
          : `${when}${cell.iso === today ? ', danes' : ''}, brez dogodkov`);
        button.append(make('span', 'cal-num', String(cell.day)));
        const marks = make('span', 'cal-marks');
        marks.setAttribute('aria-hidden', 'true');
        CATEGORIES.filter((name) => items.some((item) => item.category === name))
          .slice(0, MAX_DOTS).forEach((name) => {
            const dot = make('span', 'cal-dot');
            dot.dataset.cat = name;
            marks.append(dot);
          });
        if (items.length > MAX_DOTS) marks.append(make('span', 'cal-count', String(items.length)));
        button.append(marks);
        cells.push(button);
      });
    });
    parts.grid.replaceChildren(...cells);

    paintList(byDay);
  }

  function paintList(byDay) {
    const { parts, state } = view;
    const out = [];
    if (!state.day) {
      out.push(make('p', 'cal-note', 'Izberi dan, da vidiš dogodke.'));
    } else {
      out.push(make('h3', 'cal-list-title', dayLabel(state.day)));
      const items = byDay[state.day] || [];
      if (!items.length) {
        const anyOn = CATEGORIES.some((name) => state.filters[name]);
        out.push(make('p', 'cal-note', anyOn
          ? 'Ta dan ni dogodkov v izbranih kategorijah.' : 'Vklopi vsaj eno kategorijo.'));
      }
      items.forEach((item) => {
        const button = make('button', 'cal-event');
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        button.calItem = item;
        const mark = make('span', 'cal-dot');
        mark.dataset.cat = item.category;
        mark.setAttribute('aria-hidden', 'true');
        const time = make('span', 'cal-event-time',
          item.card.time && item.card.time !== '?' ? item.card.time : '–');
        const body = make('span', 'cal-event-body');
        body.append(make('span', 'cal-event-title', item.card.title || ''));
        const place = [item.card.venue, item.card.city].filter(Boolean).join(', ');
        body.append(make('span', 'cal-event-meta',
          place ? `${LABELS[item.category]} · ${place}` : LABELS[item.category]));
        button.append(mark, time, body);
        out.push(button);
      });
    }
    parts.list.replaceChildren(...out);
  }

  function init(options) {
    view.root = options.root;
    view.openDetails = options.openDetails;
    view.state = loadState(root.UiState ? root.UiState.get(STATE_KEY, null) : null, todayIso());
    build();
  }

  function render(data) {
    if (!view.parts) return;
    view.data = data || { groups: {}, deck: [] };
    paint();
  }

  api.init = init;
  api.render = render;
  root.CalendarView = api;
})(typeof window !== 'undefined' ? window : globalThis);

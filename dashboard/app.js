// Token Radar's dashboard, radar-3. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, and a per-protocol detail drawer
// with the model's own inputs and the protocol's farm plan. No network: every byte it shows
// is in data.js. The page recomputes each row's implied value from the snapshot figures and
// checks the number board.json carries, so the page's code and the board's data are visibly
// the same arithmetic. Farm plans are read from the data — the same strings board.json
// carries — never regenerated in the page.
//
// The shell (header, lede, controls) is built once; only the table, the model panel and the
// row count are re-rendered on interaction, so the search box and the sort buttons keep
// their focus while the user types or sorts.
(function () {
  'use strict';

  var app = document.getElementById('board');
  var DATA = window.RADAR;
  if (!DATA) {
    app.setAttribute('aria-busy', 'false');
    var missing = document.createElement('p');
    missing.className = 'sub';
    missing.textContent = 'This dashboard needs its generated data.js — run `node main.ts` from the repository root to build it.';
    app.appendChild(missing);
    return;
  }
  var state = { q: '', category: 'all', chain: 'all', wl: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  // The watchlist set, straight from the snapshot the model read: membership is a fact of the
  // data, never of a row's rank.
  var WL_SET = {};
  (DATA.watchlist || []).forEach(function (s) { WL_SET[s] = true; });

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the log-log peer fit's predicted market cap, times growth
  // and maturity. The peer multiple is fitted from the tokened peers and carried on every row.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? null : row.age_days;
    var maturity = age === null ? 1 : model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    return Math.max(1, Math.round(row.tvl_usd * row.peer_multiple * growthMult * maturity));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function launchLabel(rate) {
    if (rate >= 0.6) return 'High';
    if (rate >= 0.3) return 'Moderate';
    return 'Low';
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    var categories = {};
    var chains = {};
    var slugs = {};
    DATA.rows.forEach(function (r) {
      categories[r.category || 'Other'] = true;
      slugs[r.slug] = true;
      (r.chains || []).forEach(function (c) { chains[c] = true; });
    });
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category') && categories[params.get('category')]) state.category = params.get('category');
    if (params.get('chain') && chains[params.get('chain')]) state.chain = params.get('chain');
    if (params.get('wl') === '1') state.wl = true;
    if (params.get('p') && slugs[params.get('p')]) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wl) params.set('wl', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !WL_SET[r.slug]) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'peer') { av = a.peer_multiple; bv = b.peer_multiple; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    var total = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Total implied value ', el('b', { text: fmtUsd(total) })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    var v = DATA.validation;
    var covered = DATA.rows.filter(function (r) { return WL_SET[r.slug]; }).length;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', null, 'The watchlist is the floor: every protocol with at least ', el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M' }), ' of TVL and no token on record. The early radar adds ', el('b', { text: String(DATA.early_size) }), ' more pre-token protocols below that floor — every rankable one in the snapshot. Implied value is a fitted peer estimate, not a promise and not a prediction that a token is issued.')
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: covered + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Peer multiple (global median)' }), el('b', { text: String(v.global_multiple) + 'x on ' + v.peers + ' peers' })),
        el('div', { class: 'fact' }, el('span', { text: 'Held-out median error' }), el('b', { text: (v.splits[0].median_ape * 100).toFixed(0) + '% / ' + (v.splits[1].median_ape * 100).toFixed(0) + '%' }))
      )
    );
  }

  var searchInput = null;
  var catSel = null;
  var chainSel = null;
  var wlBox = null;
  var preBtn = null;
  var liveBtn = null;
  var countEl = null;

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    searchInput = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board', 'data-focus-key': 'search' });
    searchInput.addEventListener('input', function () { state.q = searchInput.value; writeHash(); render(); });
    catSel = el('select', { id: 'category', 'aria-label': 'Filter by category', 'data-focus-key': 'category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain', 'data-focus-key': 'chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    wlBox = el('input', { type: 'checkbox', id: 'wl', checked: state.wl ? 'checked' : null, 'data-focus-key': 'wl' });
    wlBox.addEventListener('change', function () { state.wl = wlBox.checked; writeHash(); render(); });
    preBtn = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', 'data-focus-key': 'tab-pre', onclick: function () { state.tab = 'pre-token'; render(); } });
    liveBtn = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', 'data-focus-key': 'tab-live', onclick: function () { state.tab = 'live'; render(); } });
    countEl = el('span', { class: 'count', text: '' });
    return el('div', { class: 'controls' },
      el('div', { class: 'field search' }, el('label', { for: 'q', text: 'Search' }), searchInput),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('label', { class: 'check', for: 'wl' }, wlBox, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, preBtn, liveBtn)),
      countEl
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', 'data-focus-key': 'sort:' + key, onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = (key === 'name' || key === 'rank') ? 1 : -1; }
        render();
      } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' \u25bc' : ' \u25b2' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', 'data-focus-key': 'clear', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.wl = false; writeHash(); render(); } })
      ));
    }
    var max = (DATA.rows[0] && DATA.rows[0].implied_value_usd) || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        class: r.rank <= 3 ? 'top3' : null,
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('span', null, el('b', { text: r.name }), WL_SET[r.slug] ? el('span', { class: 'badge', text: 'watchlist' }) : null),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', { class: 'board' },
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', { class: 'live' },
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var v = DATA.validation;
    var peerRows = DATA.peers.filter(function (p) { return p.peers > 0; }).sort(function (a, b) { return b.multiple - a.multiple; });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one fitted function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The peer fit is computed at run time from the protocols that already trade; the launch signal below is shown, never multiplied in, because the board values a token if it launched, it does not predict that one will.' }),
      el('div', { class: 'formula' },
        el('b', { text: 'implied = round( predicted_mcap x growth x maturity )' }),
        el('br'),
        'predicted_mcap = exp( intercept(category) + ' + DATA.log_slope.toFixed(3) + ' x ln(tvl_usd) ) — a log-log fit over the tokened peers',
        el('br'),
        'intercept(category) = shrunk median log-residual of the category\u2019s tokened peers (weight ' + m.shrink_weight + ' toward the global intercept); the peer multiple shown per row is predicted_mcap / tvl_usd, clamped ' + m.multiple_floor + '–' + m.multiple_cap,
        el('br'),
        'growth = 1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight,
        el('br'),
        'maturity = ' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ' (unknown age: 1.00)'
      ),
      el('p', { class: 'sub', text: 'Validation, fitted twice on held-out peers: ' + v.splits[0].name + ' (train ' + v.splits[0].train + ', test ' + v.splits[0].test + ') median error ' + (v.splits[0].median_ape * 100).toFixed(1) + '%; ' + v.splits[1].name + ' (train ' + v.splits[1].train + ', test ' + v.splits[1].test + ') median error ' + (v.splits[1].median_ape * 100).toFixed(1) + '%; in-sample median error ' + (v.in_sample_median_ape * 100).toFixed(1) + '%. Market cap per dollar of TVL is widely dispersed, so a peer estimate is a central value with wide error bars — the board says so instead of pretending precision.' }),
      el('h3', { text: 'Fitted peer multiples by category (at each category\u2019s median peer TVL)' }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'peers' },
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', class: 'num', text: 'Peers' }), el('th', { scope: 'col', class: 'num', text: 'Multiple' }))),
        el('tbody', null, peerRows.map(function (p) {
          return el('tr', null, el('td', { text: p.category }), el('td', { class: 'num', text: String(p.peers) }), el('td', { class: 'num', text: p.multiple.toFixed(3) + 'x' }));
        }))
      ))
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  var currentDetailSlug = null;
  dialog.addEventListener('close', function () { state.selected = null; currentDetailSlug = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    if (dialog.open && currentDetailSlug === slug) return;
    state.selected = slug;
    currentDetailSlug = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps || [];
    var peer = DATA.peers.filter(function (p) { return p.category === (row.category || 'Other'); })[0];
    var recomputed = impliedOf(row, DATA.model);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (WL_SET[row.slug] ? ' · watchlist' : ' · early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Peer multiple (' + (row.category || 'Other') + ')' }), el('b', { class: 'num', text: row.peer_multiple.toFixed(3) + 'x on ' + row.peer_count + (row.peer_count === 1 ? ' peer' : ' peers') })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: row.growth_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: row.maturity_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('div', { class: 'breakdown' },
        el('div', { class: 'brow' }, el('span', { text: 'Peer multiple' }), el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.round((row.peer_multiple / 1) * 100) + '%' })), el('span', { class: 'num', text: row.peer_multiple.toFixed(2) + 'x' })),
        el('div', { class: 'brow' }, el('span', { text: 'Growth' }), el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.round(((row.growth_multiplier - 0.85) / 0.45) * 100) + '%' })), el('span', { class: 'num', text: row.growth_multiplier.toFixed(4) })),
        el('div', { class: 'brow' }, el('span', { text: 'Maturity' }), el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.round(((row.maturity_multiplier - 0.85) / 0.3) * 100) + '%' })), el('span', { class: 'num', text: row.maturity_multiplier.toFixed(4) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' }),
      el('p', { class: 'note', text: 'Launch signal (shown, not multiplied in): ' + (row.token_rate * 100).toFixed(0) + '% of protocols in ' + (row.category || 'Other') + ' already record a token — ' + launchLabel(row.token_rate) + ' peer token rate. This protocol records no token; that is the snapshot\u2019s record, not proof it has none.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('p', { class: 'total', text: 'Plan total: ' + (row.plan_total || '') }),
      el('p', { class: 'note', text: 'Costs are gas on ' + (row.chains && row.chains.length ? row.chains[0] : 'its main chain') + ' plus the capital at risk. Never pay anyone to claim an airdrop; claim only from the protocol\u2019s own page.' })
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  var shell = null;
  var tableSlot = null;
  var modelSlot = null;

  function buildShell() {
    shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    tableSlot = el('div');
    shell.appendChild(tableSlot);
    modelSlot = el('div');
    shell.appendChild(modelSlot);
    app.appendChild(shell);
    if (!dialog.isConnected) app.appendChild(dialog);
  }

  function render() {
    var active = document.activeElement;
    var focusKey = active && active.getAttribute ? active.getAttribute('data-focus-key') : null;
    var selStart = null;
    var selEnd = null;
    if (active === searchInput) { selStart = searchInput.selectionStart; selEnd = searchInput.selectionEnd; }
    searchInput.value = state.q;
    catSel.value = state.category;
    chainSel.value = state.chain;
    wlBox.checked = state.wl;
    preBtn.setAttribute('aria-pressed', state.tab === 'pre-token' ? 'true' : 'false');
    liveBtn.setAttribute('aria-pressed', state.tab === 'live' ? 'true' : 'false');
    countEl.textContent = state.tab === 'pre-token' ? filteredRows().length + ' rows shown' : DATA.live.length + ' live-token protocols';
    tableSlot.textContent = '';
    tableSlot.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    modelSlot.textContent = '';
    if (state.tab === 'pre-token') modelSlot.appendChild(modelPanel());
    app.setAttribute('aria-busy', 'false');
    if (state.selected) openDetail(state.selected);
    if (focusKey) {
      var next = shell.querySelector('[data-focus-key="' + focusKey + '"]');
      if (next) {
        next.focus();
        if (next === searchInput && selStart !== null) {
          try { searchInput.setSelectionRange(selStart, selEnd); } catch (e) { /* caret restore is best-effort */ }
        }
      } else if (focusKey === 'clear') {
        searchInput.focus();
      }
    }
  }

  readHash();
  buildShell();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();

/* ==========================================================================
   마일리지환급표 — 자동차보험 마일리지 특약 & 만기 환급액 계산기
   브라우저 안에서만 계산 · 외부 요청 없음 · 입력값은 localStorage 저장
   --------------------------------------------------------------------------
   기준 확인일 2026-12-30
   · 후할인(만기 환급) 방식 기준: 연환산 주행거리 = 누적 km ÷ 경과일 × 365
   · 환급액 = 할인 대상 보험료 × 구간 환급률
   · 프리셋 환급률은 2026년 공개된 보험사 안내를 참고한 '예시 수치'
     - 삼성화재 Eco마일리지 (2026-04-11 보험시작일 기준, 개인 승용 전기·수소 제외)
     - 현대해상 ECO마일리지 (계기판 사진 전송, 2026-03-21 보험시작일 기준)
     - KB손해보험 마일리지 할인 (사진등록 하한, 2026-04-16 보험시기 이후)
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.MILEAGE_REBATE_CONFIG || {};
  var STORAGE_KEY = 'mileage-rebate.v1.state';
  var MAN = 10000;

  var POLICY = {
    verified: '2026-12-30',
    mode: '후할인(만기 환급) 기준',
    annualDays: 365,
    photoWindowDays: 30
  };

  /* 보험사 대표 마일리지 구간 프리셋 — 예시 수치, 사용자가 직접 편집 가능 */
  var PRESETS = {
    samsung: {
      label: '삼성화재',
      note: '삼성화재 Eco마일리지 참고(개인 승용, 2026-04-11 보험시작일 기준) — 예시 수치예요. 실제 계약 조건에 따라 달라질 수 있어요.',
      tiers: [
        { km: 2000, rate: 34 }, { km: 3000, rate: 28 }, { km: 5000, rate: 23 },
        { km: 7000, rate: 21 }, { km: 10000, rate: 12 }, { km: 12000, rate: 5 }, { km: 15000, rate: 1 }
      ]
    },
    hyundai: {
      label: '현대해상',
      note: '현대해상 ECO마일리지 참고(계기판 사진 전송, 2026-03-21 보험시작일 기준, 8단계) — 예시 수치예요.',
      tiers: [
        { km: 1000, rate: 45.2 }, { km: 3000, rate: 36.3 }, { km: 5000, rate: 29.3 }, { km: 8000, rate: 22.0 },
        { km: 10000, rate: 17.8 }, { km: 12000, rate: 8.5 }, { km: 15000, rate: 4.9 }, { km: 18000, rate: 2.2 }
      ]
    },
    kb: {
      label: 'KB손해보험',
      note: 'KB손해보험 마일리지 할인 참고(사진등록 방식 하한, 2026-04-16 보험시기 이후) — 예시 수치예요. 실제 할인율은 범위로 안내돼요.',
      tiers: [
        { km: 2000, rate: 33.6 }, { km: 4000, rate: 28.5 }, { km: 5000, rate: 24.7 }, { km: 8000, rate: 20.7 },
        { km: 10000, rate: 15.3 }, { km: 12000, rate: 5.1 }, { km: 15000, rate: 3.0 }
      ]
    }
  };

  var DEFAULT_STATE = {
    premium: 68, km: 4000, days: 300,
    preset: 'samsung',
    tiers: clone(PRESETS.samsung.tiers),
    startDate: '2026-01-01',
    checks: { start_odo: false, start_plate: false, end_odo: false, end_plate: false }
  };
  var state = load();

  /* ---------- helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(v, fb) {
    var n = parseFloat(String(v).replace(/[,\s]/g, ''));
    return isFinite(n) ? n : (fb || 0);
  }
  function clampNum(v, min, max, fb) {
    var n = num(v, fb);
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }
  function fmtWon(won) {
    var n = Math.round(won + 1e-9);
    var neg = n < 0;
    return (neg ? '-' : '') + Math.abs(n).toLocaleString('ko-KR') + '원';
  }
  function fmtKm(km) {
    var n = Math.round(km + 1e-9);
    return n.toLocaleString('ko-KR') + 'km';
  }
  function fmtKm1(km) {
    var r = Math.round(km * 10) / 10;
    return r.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + 'km';
  }
  function pctStr(n) {
    var r = Math.round(n * 10) / 10;
    return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)) + '%';
  }
  function fmtDate(d) {
    if (!(d instanceof Date) || isNaN(d.getTime())) return '—';
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + dd;
  }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function parseDate(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  /* ---------- persistence ---------- */
  function normalizeTiers(tiers) {
    if (!Array.isArray(tiers) || !tiers.length) return clone(PRESETS.samsung.tiers);
    var out = [];
    tiers.forEach(function (t) {
      var km = num(t.km, 0), rate = num(t.rate, 0);
      if (km > 0 && rate >= 0 && rate <= 100) out.push({ km: km, rate: rate });
    });
    if (!out.length) return clone(PRESETS.samsung.tiers);
    out.sort(function (a, b) { return a.km - b.km; });
    return out;
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      var o = JSON.parse(raw) || {};
      var s = clone(DEFAULT_STATE);
      if (isFinite(parseFloat(o.premium))) s.premium = parseFloat(o.premium);
      if (isFinite(parseFloat(o.km))) s.km = parseFloat(o.km);
      if (isFinite(parseFloat(o.days))) s.days = parseFloat(o.days);
      if (typeof o.preset === 'string' && (o.preset === 'custom' || PRESETS[o.preset])) s.preset = o.preset;
      if (Array.isArray(o.tiers)) s.tiers = normalizeTiers(o.tiers);
      if (typeof o.startDate === 'string' && parseDate(o.startDate)) s.startDate = o.startDate;
      if (o.checks && typeof o.checks === 'object') {
        Object.keys(s.checks).forEach(function (k) { s.checks[k] = !!o.checks[k]; });
      }
      return s;
    } catch (e) { return clone(DEFAULT_STATE); }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ---------- core calculation ---------- */
  function calcCore(inp) {
    inp = inp || {};
    var premiumMan = Math.max(0, num(inp.premium, DEFAULT_STATE.premium));
    var premium = premiumMan * MAN;
    var km = Math.max(0, num(inp.km, 0));
    var daysRaw = num(inp.days, 0);
    var days = clampNum(daysRaw, 1, 366, 1);
    var annualKm = km / days * POLICY.annualDays;
    var tiers = normalizeTiers(inp.tiers || state.tiers);

    var currentIndex = -1;
    for (var i = 0; i < tiers.length; i++) {
      if (annualKm <= tiers[i].km + 1e-9) { currentIndex = i; break; }
    }
    var hasTier = currentIndex >= 0;
    var rate = hasTier ? tiers[currentIndex].rate : 0;
    var refund = hasTier ? premium * rate / 100 : 0;
    var netAnnual = premium - refund;
    var netMonthly = netAnnual / 12;

    var top = false;
    var nextTier = null;
    var marginKm = null;
    var lowerRate = null;
    if (hasTier) {
      marginKm = tiers[currentIndex].km - annualKm;
      if (currentIndex > 0) {
        var nt = tiers[currentIndex - 1];
        nextTier = {
          km: nt.km, rate: nt.rate,
          gapKm: Math.max(0, annualKm - nt.km),
          extraRefund: premium * (nt.rate - rate) / 100
        };
      } else {
        top = true;
      }
      if (currentIndex < tiers.length - 1) lowerRate = tiers[currentIndex + 1].rate;
    }

    var maxTier = tiers[tiers.length - 1];
    var overKm = hasTier ? 0 : Math.max(0, annualKm - maxTier.km);
    var potentialRefund = hasTier ? 0 : premium * maxTier.rate / 100;
    var potentialRate = hasTier ? 0 : maxTier.rate;

    var warnings = [];
    if (daysRaw < 1) warnings.push('경과 일수를 1일 이상 입력해 주세요.');
    if (km > 0 && daysRaw > 0 && annualKm > 100000) warnings.push('연환산 주행거리가 100,000km를 넘어요 — 누적 주행거리·경과 일수를 확인해 주세요.');

    return {
      premiumMan: premiumMan, premium: premium, km: km, days: days, daysRaw: daysRaw,
      annualKm: annualKm, tiers: tiers, currentIndex: currentIndex, hasTier: hasTier,
      tier: hasTier ? tiers[currentIndex] : null, rate: rate, refund: refund,
      netAnnual: netAnnual, netMonthly: netMonthly,
      top: top, nextTier: nextTier, marginKm: marginKm, lowerRate: lowerRate,
      maxTier: maxTier, overKm: overKm, potentialRefund: potentialRefund, potentialRate: potentialRate,
      warnings: warnings
    };
  }

  /* ---------- rendering ---------- */
  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function renderBars(res) {
    var host = $('#compareBars');
    if (!host) return;
    var maxRefund = 0;
    res.tiers.forEach(function (t) { var v = res.premium * t.rate / 100; if (v > maxRefund) maxRefund = v; });
    host.innerHTML = res.tiers.map(function (t, i) {
      var refund = res.premium * t.rate / 100;
      var width = maxRefund > 0 ? Math.max(3, Math.round(refund / maxRefund * 100)) : 0;
      var cur = i === res.currentIndex;
      return '<div class="cbar' + (cur ? ' is-current' : '') + '" data-key="tier-' + i + '" role="listitem">' +
        '<span class="cbar-label">' + esc(fmtKm(t.km)) + ' 이하<small>환급률 ' + esc(pctStr(t.rate)) + (cur ? ' · 내 구간' : '') + '</small></span>' +
        '<span class="cbar-track"><span class="cbar-fill" style="width:' + width + '%"></span></span>' +
        '<span class="cbar-val">' + esc(fmtWon(refund)) + '</span>' +
      '</div>';
    }).join('');
  }

  function renderTierTable() {
    var body = $('#tierBody');
    if (!body) return;
    body.innerHTML = state.tiers.map(function (t, i) {
      return '<tr data-idx="' + i + '">' +
        '<td><input type="number" class="tier-km" inputmode="numeric" min="100" max="100000" step="100" value="' + esc(t.km) + '" aria-label="' + (i + 1) + '번째 구간 상한 km"></td>' +
        '<td><input type="number" class="tier-rate" inputmode="decimal" min="0" max="100" step="0.1" value="' + esc(t.rate) + '" aria-label="' + (i + 1) + '번째 구간 환급률"></td>' +
        '<td><button type="button" class="tier-del" data-idx="' + i + '" aria-label="' + (i + 1) + '번째 구간 삭제">삭제</button></td>' +
      '</tr>';
    }).join('');
  }

  function renderChecks() {
    var keys = ['start_odo', 'start_plate', 'end_odo', 'end_plate'];
    var done = 0;
    keys.forEach(function (k) {
      var el = $('input[data-check="' + k + '"]');
      if (el) el.checked = !!state.checks[k];
      if (state.checks[k]) done += 1;
    });
    setText('checkProgress', done + ' / 4 완료');
    var bar = $('#checkBar');
    if (bar) bar.style.width = (done / 4 * 100) + '%';
  }

  function renderDates() {
    var d = parseDate(state.startDate);
    if (!d) {
      setText('endDate', '—'); setText('photoStart', '—'); setText('photoDeadline', '—');
      return;
    }
    var end = addDays(d, 364); /* 시작일 + 1년 − 1일 */
    if (d.getMonth() === 1 && d.getDate() === 29) end = new Date(d.getFullYear() + 1, 1, 28);
    var deadline = addDays(end, POLICY.photoWindowDays);
    setText('endDate', fmtDate(end));
    setText('photoStart', fmtDate(d) + ' (개시일)');
    setText('photoDeadline', fmtDate(deadline) + ' (' + fmtDate(end) + ' + 30일)');
  }

  function render(opts) {
    opts = opts || {};
    var res = calcCore({
      premium: state.premium, km: state.km, days: state.days, tiers: state.tiers
    });

    setText('annualInline', fmtKm(res.annualKm));

    var warn = $('#calcWarning');
    if (warn) {
      warn.hidden = res.warnings.length === 0;
      warn.textContent = res.warnings.join(' ');
    }

    var headline = $('#verdictHeadline');
    if (headline) {
      headline.classList.toggle('is-none', !res.hasTier && res.daysRaw >= 1 && res.premium > 0);
      if (res.premium <= 0) headline.textContent = '보험료를 입력하면 예상 환급액을 알려드려요.';
      else if (res.daysRaw < 1) headline.textContent = '경과 일수를 입력해 주세요.';
      else if (!res.hasTier) headline.textContent = '연 ' + fmtKm(res.annualKm) + ' → 환급 구간에 해당하지 않아요';
      else headline.textContent = '연 ' + fmtKm(res.annualKm) + ' · ' + fmtKm(res.tier.km) + ' 이하 구간 → ' + pctStr(res.rate) + ' 환급';
    }

    var sub = $('#verdictSub');
    if (sub) {
      if (res.premium <= 0) sub.textContent = '할인 대상 보험료를 입력하면 구간별 환급액을 계산해 드려요.';
      else if (!res.hasTier) sub.textContent = '가장 낮은 구간은 ' + fmtKm(res.maxTier.km) + ' 이하(' + pctStr(res.potentialRate) + ')예요. ' + fmtKm(res.overKm) + '만 덜 타면 ' + fmtWon(res.potentialRefund) + '을 돌려받을 수 있어요.';
      else sub.textContent = '할인 대상 보험료 ' + fmtWon(res.premium) + ' 기준 예상 환급액 ' + fmtWon(res.refund) + ' — 실질 보험료는 연 ' + fmtWon(res.netAnnual) + '이에요.';
    }

    setText('refundBig', res.hasTier ? fmtWon(res.refund) : '0원');
    setText('refundNote', res.hasTier ? ('보험료 × ' + pctStr(res.rate)) : (res.premium > 0 ? '구간 미해당' : '보험료를 입력해 주세요'));
    setText('rateBig', res.hasTier ? pctStr(res.rate) : '0%');
    setText('rateNote', res.hasTier ? (fmtKm(res.tier.km) + ' 이하 구간') : ('최고 구간 ' + fmtKm(res.maxTier.km) + ' 초과'));
    setText('netAnnual', fmtWon(res.netAnnual));
    setText('netMonthly', fmtWon(res.netMonthly));
    setText('annualKm', fmtKm(res.annualKm));
    setText('annualNote', '누적 ' + fmtKm(res.km) + ' ÷ ' + res.days + '일 × 365');

    if (res.hasTier && !res.top && res.nextTier) {
      setText('gapKm', fmtKm(res.nextTier.gapKm));
      setText('gapNote', fmtKm(res.nextTier.km) + ' 이하 구간까지');
    } else if (res.top) {
      setText('gapKm', '0km');
      setText('gapNote', '최고 환급률 구간');
    } else {
      setText('gapKm', fmtKm(res.overKm));
      setText('gapNote', fmtKm(res.maxTier.km) + ' 이하까지 줄이기');
    }

    var next = $('#nextTier');
    if (next) {
      next.classList.remove('is-top', 'is-none');
      if (res.premium <= 0) {
        next.textContent = '보험료를 입력하면 다음 구간의 추가 환급액도 알려드려요.';
      } else if (res.daysRaw < 1) {
        next.textContent = '경과 일수를 입력하면 연환산 주행거리를 계산해 드려요.';
      } else if (res.top) {
        next.classList.add('is-top');
        next.textContent = '이미 최고 환급률 구간(' + pctStr(res.rate) + ')이에요 — 더 줄일 구간이 없어요.';
      } else if (res.hasTier && res.nextTier) {
        if (res.nextTier.gapKm < 0.5) {
          next.textContent = '상한에 딱 걸쳐 있어요 — 조금만 덜 타면 +' + fmtWon(res.nextTier.extraRefund) + ' 더 환급! (' + fmtKm(res.nextTier.km) + ' 이하 · ' + pctStr(res.nextTier.rate) + ')';
        } else {
          next.textContent = fmtKm(res.nextTier.gapKm) + '만 덜 타면 +' + fmtWon(res.nextTier.extraRefund) + ' 더 환급! (' + fmtKm(res.nextTier.km) + ' 이하 · ' + pctStr(res.nextTier.rate) + ')';
        }
      } else {
        next.classList.add('is-none');
        next.textContent = fmtKm(res.overKm) + '만 덜 타면 ' + fmtKm(res.maxTier.km) + ' 이하 구간 — ' + fmtWon(res.potentialRefund) + ' 환급 (' + pctStr(res.potentialRate) + ')';
      }
    }

    var bnote = $('#boundaryNote');
    if (bnote) {
      if (res.hasTier && res.marginKm !== null) {
        var marginTxt = res.marginKm < 0.5 ? '0km' : fmtKm1(res.marginKm);
        var tail = res.lowerRate !== null ? ' 지금보다 ' + marginTxt + '만 더 타면 다음 구간(' + pctStr(res.lowerRate) + ')이 적용돼요.' : ' 이미 가장 높은 구간 상한이에요.';
        bnote.textContent = '경계 여유 ' + marginTxt + ' — ' + fmtKm(res.tier.km) + ' 상한까지.' + tail;
      } else {
        bnote.textContent = '연환산 주행거리가 가장 낮은 구간의 상한(' + fmtKm(res.maxTier.km) + ')을 넘으면 환급 대상에서 빠져요.';
      }
    }

    renderBars(res);

    if (!opts.skipTierTable) renderTierTable();
    renderChecks();
    renderDates();
    syncPresetButtons();
    save();
  }

  function syncPresetButtons() {
    $all('.preset-btn').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-preset') === state.preset ? 'true' : 'false');
    });
    var note = $('#presetNote');
    if (note) {
      if (state.preset === 'custom') note.textContent = '직접 편집한 구간표를 사용 중이에요. 예시 프리셋을 누르면 그 표로 되돌아가요.';
      else if (PRESETS[state.preset]) note.textContent = PRESETS[state.preset].note;
      else note.textContent = '';
    }
  }

  /* ---------- copy summary ---------- */
  function summary() {
    var res = calcCore({ premium: state.premium, km: state.km, days: state.days, tiers: state.tiers });
    var lines = ['[마일리지환급표] 자동차보험 마일리지 만기 환급 계산 (기준 확인일 ' + POLICY.verified + ')'];
    lines.push('할인 대상 보험료 ' + fmtWon(res.premium) + ' (연) · 누적 ' + fmtKm(res.km) + ' / ' + res.days + '일');
    lines.push('만기 예상 연환산 주행거리 ' + fmtKm(res.annualKm));
    if (res.hasTier) {
      lines.push('해당 구간 ' + fmtKm(res.tier.km) + ' 이하 · 환급률 ' + pctStr(res.rate));
      lines.push('예상 환급액 ' + fmtWon(res.refund) + ' · 실질 연간 보험료 ' + fmtWon(res.netAnnual) + ' · 실질 월간 ' + fmtWon(res.netMonthly));
      if (res.nextTier) lines.push('다음 구간까지 ' + fmtKm(res.nextTier.gapKm) + ' 덜 타면 +' + fmtWon(res.nextTier.extraRefund) + ' 더 환급 (' + fmtKm(res.nextTier.km) + ' 이하 · ' + pctStr(res.nextTier.rate) + ')');
      else if (res.top) lines.push('이미 최고 환급률 구간이에요.');
    } else {
      lines.push('환급 구간 미해당 — ' + fmtKm(res.overKm) + '만 덜 타면 ' + fmtKm(res.maxTier.km) + ' 이하 구간(' + fmtWon(res.potentialRefund) + ')');
    }
    lines.push('검사: 0 / 4 사진 등록 — 체크리스트를 확인하세요.');
    lines.push('예시 환급률 기준 참고용 모의계산입니다. 실제 환급률·기한은 가입 보험사 공식 안내를 확인하세요.');
    return lines.join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했어요.'); }, function () { fallbackCopy(text); });
    }
    fallbackCopy(text);
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
      toast('결과를 복사했어요.');
    } catch (e) { toast('복사에 실패했어요. 직접 선택해 복사해 주세요.'); }
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg; el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  /* ---------- banner slots (config-driven) ---------- */
  function renderSlots() {
    var kit = CFG.paidKit || {};
    var kitSlot = document.getElementById('paid-kit-slot');
    if (kitSlot) {
      if (kit.enabled && kit.url) {
        kitSlot.hidden = false;
        kitSlot.setAttribute('data-slot-state', 'active');
        kitSlot.innerHTML =
          '<aside class="promo-card promo-kit" id="paid-kit-card" aria-label="' + esc(kit.title || '연결 배너') + '">' +
            '<div class="promo-body">' +
              '<span class="promo-badge">' + esc(kit.badge || '추천') + '</span>' +
              '<h3 class="promo-title">' + esc(kit.title || '') + '</h3>' +
              '<p class="promo-desc">' + esc(kit.description || '') + '</p>' +
              (kit.note ? '<p class="promo-note">' + esc(kit.note) + '</p>' : '') +
            '</div>' +
            '<div class="promo-action">' +
              '<a class="btn btn-primary" id="paid-kit-cta" href="' + esc(kit.url) + '" target="_blank" rel="' + esc(kit.rel || 'noopener') + '" data-goatcounter-click="banner:car-insurance-rebate-calc:ai-income-finder">' + esc(kit.ctaLabel || '보러 가기') + '</a>' +
            '</div>' +
          '</aside>';
      } else {
        kitSlot.hidden = true; kitSlot.setAttribute('data-slot-state', 'off'); kitSlot.innerHTML = '';
      }
    }

    var cp = CFG.coupangBanner || {};
    var cpSlot = document.getElementById('coupang-banner-slot');
    if (cpSlot) {
      if (cp.enabled && cp.url) {
        cpSlot.hidden = false; cpSlot.setAttribute('data-slot-state', 'active');
        cpSlot.innerHTML =
          '<aside class="promo-card promo-coupang" id="coupang-banner" aria-label="' + esc(cp.title || '쿠팡 파트너스 배너') + '">' +
            (cp.imageUrl ? '<img class="promo-image" src="' + esc(cp.imageUrl) + '" alt="" loading="lazy">' : '') +
            '<div class="promo-body">' +
              '<span class="promo-badge">' + esc(cp.badge || '쿠팡 파트너스') + '</span>' +
              '<h3 class="promo-title">' + esc(cp.title || '') + '</h3>' +
              '<p class="promo-desc">' + esc(cp.description || '') + '</p>' +
              '<p class="promo-disclosure" id="coupang-disclosure">' + esc(cp.disclosure || '') + '</p>' +
            '</div>' +
            '<div class="promo-action"><a class="btn btn-primary" id="coupang-cta" href="' + esc(cp.url) + '" target="_blank" rel="noopener sponsored" data-goatcounter-click="coupang:car-insurance-rebate-calc-bottom">' + esc(cp.ctaLabel || '보러 가기') + '</a></div>' +
          '</aside>';
      } else {
        cpSlot.hidden = true; cpSlot.setAttribute('data-slot-state', 'off'); cpSlot.innerHTML = '';
      }
    }

    var cm = CFG.coupangMidBanner || {};
    var cmSlot = document.getElementById('coupang-mid-slot');
    if (cmSlot) {
      if (cm.enabled && cm.url) {
        cmSlot.hidden = false; cmSlot.setAttribute('data-slot-state', 'active');
        cmSlot.innerHTML =
          '<a class="tip-pick" id="coupang-mid-card" href="' + esc(cm.url) + '" target="_blank" rel="noopener sponsored" data-goatcounter-click="coupang:car-insurance-rebate-calc-mid">' +
            (cm.kicker ? '<span class="tip-pick-kicker">' + esc(cm.kicker) + '</span>' : '') +
            '<span class="tip-pick-title">' + esc(cm.title || '') + '</span>' +
            '<span class="tip-pick-desc">' + esc(cm.description) + '</span>' +
            '<span class="tip-pick-more" id="coupang-mid-cta">' + esc(cm.ctaLabel || '자세히 보기') + ' <span aria-hidden="true">→</span></span>' +
            '<span class="tip-pick-foot"><span class="tip-pick-partner">쿠팡 파트너스</span><span id="coupang-mid-disclosure">' + esc(cm.disclosure || '') + '</span></span>' +
          '</a>';
      } else {
        cmSlot.hidden = true; cmSlot.setAttribute('data-slot-state', 'off'); cmSlot.innerHTML = '';
      }
    }
  }

  /* ---------- init ---------- */
  function syncInputs() {
    var p = $('#premium'); if (p) p.value = state.premium;
    var k = $('#km'); if (k) k.value = state.km;
    var d = $('#days'); if (d) d.value = state.days;
    var sd = $('#startDate'); if (sd) sd.value = state.startDate;
  }

  function init() {
    var form = $('#calcForm');
    if (!form) return;
    renderSlots();
    syncInputs();

    form.addEventListener('input', function (e) {
      var id = e.target && e.target.id;
      if (id === 'premium') state.premium = num(e.target.value, 0);
      else if (id === 'km') state.km = num(e.target.value, 0);
      else if (id === 'days') state.days = num(e.target.value, 0);
      else return;
      render();
    });

    var startDate = $('#startDate');
    if (startDate) {
      startDate.addEventListener('input', function () { state.startDate = startDate.value; render(); });
      startDate.addEventListener('change', function () { state.startDate = startDate.value; render(); });
    }

    $all('.chip-btn[data-fill]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var el = $(btn.getAttribute('data-target'));
        if (!el) return;
        el.value = btn.getAttribute('data-fill');
        if (el.id === 'premium') state.premium = num(el.value, 0);
        render();
      });
    });

    $all('.preset-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-preset');
        if (!PRESETS[key]) return;
        state.preset = key;
        state.tiers = clone(PRESETS[key].tiers);
        render();
        toast(PRESETS[key].label + ' 예시 구간표를 불러왔어요.');
      });
    });

    var tierBody = $('#tierBody');
    if (tierBody) {
      tierBody.addEventListener('input', function (e) {
        var tr = e.target.closest ? e.target.closest('tr') : null;
        if (!tr) return;
        var idx = Number(tr.getAttribute('data-idx'));
        if (!state.tiers[idx]) return;
        if (e.target.classList.contains('tier-km')) state.tiers[idx].km = num(e.target.value, 0);
        else if (e.target.classList.contains('tier-rate')) state.tiers[idx].rate = num(e.target.value, 0);
        else return;
        state.tiers = normalizeTiers(state.tiers);
        state.preset = 'custom';
        render({ skipTierTable: true });
      });
      tierBody.addEventListener('click', function (e) {
        if (!e.target.classList.contains('tier-del')) return;
        if (state.tiers.length <= 1) { toast('구간은 최소 1개는 남겨 두세요.'); return; }
        var idx = Number(e.target.getAttribute('data-idx'));
        state.tiers.splice(idx, 1);
        state.preset = 'custom';
        render();
      });
    }

    var addBtn = $('#addTierBtn');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        var last = state.tiers[state.tiers.length - 1] || { km: 15000, rate: 1 };
        var newKm = last.km + 2000;
        var newRate = Math.max(0, Math.round((last.rate - 1) * 10) / 10);
        state.tiers.push({ km: newKm, rate: newRate });
        state.tiers = normalizeTiers(state.tiers);
        state.preset = 'custom';
        render();
      });
    }

    $all('input[data-check]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        state.checks[cb.getAttribute('data-check')] = cb.checked;
        renderChecks();
        save();
      });
    });

    var copyBtn = $('#copyBtn');
    if (copyBtn) copyBtn.addEventListener('click', function () { copyText(summary()); });

    var resetBtn = $('#resetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state = clone(DEFAULT_STATE);
        syncInputs();
        render();
        toast('기본값으로 되돌렸어요.');
      });
    }

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* public API for tests / debugging (no network) */
  window.MileageRebate = {
    POLICY: POLICY,
    PRESETS: PRESETS,
    STORAGE_KEY: STORAGE_KEY,
    calc: calcCore,
    fmtWon: fmtWon,
    fmtKm: fmtKm
  };
})();

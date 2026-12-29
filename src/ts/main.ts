import { User } from 'firebase/auth';
import { onAuthChange, loginWithGoogle, logout } from './auth';
import { showToast, openOverlay, closeOverlay, textEl, button, guardImeEnter } from './ui';
import { submitFeedback } from './feedback';
import { todayKey, dateKey, labelOf, daysInMonth, hashString, parseKey, addDays } from './dates';
import {
  TIMINGS, TIMING_LABEL, DEFAULT_ITEMS, DEFAULT_PERIODIC, INTERVAL_OPTIONS, TIPS, ACHIEVE_RATE,
} from './templates';
import {
  subscribeItems, createItem, updateItem, deleteItem,
  subscribePeriodic, createPeriodic, updatePeriodic, markPeriodicDone, deletePeriodic,
  subscribeDays, setCheck, seedTemplates, applyPlan, subscribeMeta, setFocus, Meta, setKaizen, setNote,
  setPractice, setFirstLines, setMirror,
} from './store';
import { MIRROR_HINT, MIRROR_STEPS } from './mirror';
import { BREATH, CALM_TIPS, PRACTICES } from './doudou';
import { KAIZEN_DAYS, KAIZEN_LEAD, KAIZEN_STEPS } from './kaizen';
import {
  rateOf, isAchieved, currentStreak, bestStreak, periodicInfo, sortPeriodic, PeriodicInfo, daysBetween,
} from './stats';
import { CareItem, DayLog, PeriodicItem, Timing } from './types';
import { announceRankUp, renderRankCard } from './wakuwaku';
import { XP_HINT, computeRank } from './totonoe-waku';
import { initClickTracking, track } from './analytics';
import { HeatLevel, YEAR_WEEKS, buildWeeks, renderYearHeatmap, summarizeWeeks } from './year-heatmap';
import { AreaSummary, LOOK_AREAS, LOOK_GOOD, LookArea, areaDef, areaOf, lookHeadline, summarizeAreas } from './look-points';
import { CARE_SETS, CareSet, buildSetPlan, careSet, describePlan, nightBeforeItems } from './care-set';
import { db } from './firebase';
import { mountPushPanel, forgetPushOnLogout } from './webpush';

initClickTracking();

// ============================================================
// DOM refs
// ============================================================
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const loginScreen = $('login-screen');
const appEl = $('app');
const userInfo = $('user-info');
const userAvatar = $<HTMLImageElement>('user-avatar');
const userName = $('user-name');
const btnGoogleLogin = $<HTMLButtonElement>('btn-google-login');
const btnLogout = $<HTMLButtonElement>('btn-logout');
const pushBox = $('push-box');

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tabs__btn'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('.panel'));
const countDue = $('count-due');

const todayDateEl = $('today-date');
const streakNum = $('streak-num');
const progressFill = $('progress-fill');
const progressText = $('progress-text');
const btnQuick = $<HTMLButtonElement>('btn-quick');
const btnMirror = $<HTMLButtonElement>('btn-mirror');
const mirrorStatus = $('mirror-status');
const tipText = $('tip-text');
const todayDue = $('today-due');
const todayDueList = $('today-due-list');
const todayGroups = $('today-groups');
const lookMap = $('look-map');
const lookHeadlineEl = $('look-headline');
const lookList = $('look-list');
const lookTheme = $('look-theme');
const lookSets = $('look-sets');
const btnNight = $<HTMLButtonElement>('btn-night');
const keepList = $('keep-list');
const kaizenEl = $('kaizen');
const kaizenBody = $('kaizen-body');
const doudouEl = $('doudou');
const doudouBody = $('doudou-body');
const todayEmpty = $('today-empty');
const btnSeed = $<HTMLButtonElement>('btn-seed');

const periodicList = $('periodic-list');
const periodicEmpty = $('periodic-empty');

const statStreak = $('stat-streak');
const statBest = $('stat-best');
const statMonth = $('stat-month');
const statRate = $('stat-rate');
const calendarTitle = $('calendar-title');
const calendarGrid = $('calendar-grid');
const btnPrevMonth = $<HTMLButtonElement>('btn-prev-month');
const btnNextMonth = $<HTMLButtonElement>('btn-next-month');

const itemsGroups = $('items-groups');
const btnAddItemInline = $<HTMLButtonElement>('btn-add-item-inline');
const btnFab = $<HTMLButtonElement>('btn-fab');

const itemOverlay = $('item-modal-overlay');
const itemForm = $<HTMLFormElement>('item-form');
const itemModalTitle = $('item-modal-title');
const inputItemTitle = $<HTMLInputElement>('input-item-title');
const itemTiming = $('item-timing');
const btnItemSubmit = $<HTMLButtonElement>('btn-item-submit');

const periodicOverlay = $('periodic-modal-overlay');
const periodicForm = $<HTMLFormElement>('periodic-form');
const periodicModalTitle = $('periodic-modal-title');
const inputPeriodicTitle = $<HTMLInputElement>('input-periodic-title');
const periodicIntervals = $('periodic-intervals');
const inputPeriodicInterval = $<HTMLInputElement>('input-periodic-interval');
const inputPeriodicLast = $<HTMLInputElement>('input-periodic-last');
const btnPeriodicSubmit = $<HTMLButtonElement>('btn-periodic-submit');

const checkOverlay = $('check-modal-overlay');
const checkModalTitle = $('check-modal-title');
const checkModalSub = $('check-modal-sub');
const checkModalBody = $('check-modal-body');

const confirmOverlay = $('confirm-dialog-overlay');
const confirmTitle = $('confirm-dialog-title');
const confirmText = $('confirm-dialog-text');
const btnConfirmCancel = $<HTMLButtonElement>('btn-confirm-cancel');
const btnConfirmOk = $<HTMLButtonElement>('btn-confirm-ok');

const feedbackBtn = $<HTMLButtonElement>('feedback-btn');
const feedbackOverlay = $('feedback-modal-overlay');
const inputFeedbackMessage = $<HTMLTextAreaElement>('input-feedback-message');
const btnFeedbackClose = $<HTMLButtonElement>('btn-feedback-close');
const btnFeedbackSend = $<HTMLButtonElement>('btn-feedback-send');

// ============================================================
// State
// ============================================================
type Tab = 'today' | 'periodic' | 'record' | 'items';
/** チェックモーダルの中身：ある日の全項目 or 外出前クイック点検 */
type CheckMode = { kind: 'day'; date: string } | { kind: 'quick' } | { kind: 'night' } | { kind: 'calm' } | { kind: 'mirror' };

interface State {
  uid: string | null;
  unsubscribes: (() => void)[];
  items: CareItem[];
  periodic: PeriodicItem[];
  days: Map<string, DayLog>;
  meta: Meta;
  loaded: { items: boolean; periodic: boolean; days: boolean };
  tab: Tab;
  viewYear: number;
  viewMonth: number;
  editingItemId: string | null;
  itemTiming: Timing;
  editingPeriodicId: string | null;
  checkMode: CheckMode | null;
  pending: Set<string>;
  confirmAction: (() => Promise<void>) | null;
}

const now = new Date();
const state: State = {
  uid: null,
  unsubscribes: [],
  items: [],
  periodic: [],
  days: new Map(),
  meta: { focusMonth: null, focusArea: null, kaizenIndex: null, kaizenStart: null, firstIntro: '', firstMeeting: '' },
  loaded: { items: false, periodic: false, days: false },
  tab: 'today',
  viewYear: now.getFullYear(),
  viewMonth: now.getMonth(),
  editingItemId: null,
  itemTiming: 'morning',
  editingPeriodicId: null,
  checkMode: null,
  pending: new Set(),
  confirmAction: null,
};

// ============================================================
// Helpers
// ============================================================
const allLoaded = (): boolean => state.loaded.items && state.loaded.periodic && state.loaded.days;

const itemsOf = (timing: Timing): CareItem[] => state.items.filter((i) => i.timing === timing);

/** 今日は現在の項目数、過去日は記録時点の項目数でチェック率を出す */
function dayRate(key: string): number {
  const day = state.days.get(key);
  if (key === todayKey()) {
    if (!day || state.items.length === 0) return 0;
    const ids = new Set(state.items.map((i) => i.id));
    const done = Array.from(day.done).filter((id) => ids.has(id)).length;
    return Math.min(1, done / state.items.length);
  }
  return rateOf(day, null);
}

const achievedOn = (key: string): boolean => isAchieved(dayRate(key));

const isDone = (date: string, itemId: string): boolean => state.days.get(date)?.done.has(itemId) ?? false;

const dueCount = (): number =>
  state.periodic.filter((p) => {
    const s = periodicInfo(p).status;
    return s === 'soon' || s === 'over';
  }).length;

/** 同じキーの処理が進行中なら何もしない（二重送信防止） */
async function withLock(key: string, fn: () => Promise<void>, errorMessage = '保存に失敗しました。通信環境を確認してください'): Promise<boolean> {
  if (state.pending.has(key)) return false;
  state.pending.add(key);
  renderAll();
  try {
    await fn();
    return true;
  } catch (err) {
    console.error(err);
    showToast(errorMessage);
    return false;
  } finally {
    state.pending.delete(key);
    renderAll();
  }
}

function askConfirm(title: string, text: string, action: () => Promise<void>, okLabel = '削除する', danger = true): void {
  confirmTitle.textContent = title;
  confirmText.textContent = text;
  btnConfirmOk.textContent = okLabel;
  btnConfirmOk.className = `btn ${danger ? 'btn--danger' : 'btn--primary'}`;
  state.confirmAction = action;
  openOverlay(confirmOverlay);
  btnConfirmCancel.focus();
}

function periodicLabel(info: PeriodicInfo, item: PeriodicItem): string {
  switch (info.status) {
    case 'none': return `${item.intervalDays}日おき・まだ記録がありません`;
    case 'over': return `${-info.remain}日過ぎています（前回から${info.elapsed}日）`;
    case 'soon': return info.remain === 0 ? '今日が目安です' : `あと${info.remain}日（そろそろ）`;
    default: return `あと${info.remain}日（前回から${info.elapsed}日）`;
  }
}

const shortDate = (key: string): string => {
  const d = parseKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

// ============================================================
// Check rows
// ============================================================
function checkRow(date: string, item: CareItem, large = false): HTMLElement {
  const done = isDone(date, item.id);
  const lockKey = `check:${date}:${item.id}`;
  const row = document.createElement('button');
  row.type = 'button';
  row.className = `check${done ? ' is-done' : ''}${large ? ' check--lg' : ''}`;
  row.setAttribute('role', 'checkbox');
  row.setAttribute('aria-checked', String(done));
  row.disabled = state.pending.has(lockKey);
  const box = document.createElement('span');
  box.className = 'check__box';
  box.setAttribute('aria-hidden', 'true');
  row.append(box, textEl('span', 'check__label', item.title));
  row.addEventListener('click', () => {
    const uid = state.uid;
    if (!uid) return;
    const before = achievedOn(date);
    void withLock(lockKey, () => setCheck(uid, date, item.id, !done, state.items.length)).then((ok) => {
      if (ok && !done && !before && achievedOn(date) && date === todayKey()) {
        showToast('今日はととのいました！');
      }
    });
  });
  return row;
}

function groupBlock(date: string, timing: Timing, list: CareItem[], large = false): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = `check-group check-group--${timing}`;
  const doneN = list.filter((i) => isDone(date, i.id)).length;
  const head = document.createElement('div');
  head.className = 'check-group__head';
  head.append(
    textEl('h3', 'check-group__title', TIMING_LABEL[timing]),
    textEl('span', 'check-group__count', `${doneN}/${list.length}`),
  );
  const body = document.createElement('div');
  body.className = 'check-group__list';
  list.forEach((it) => body.appendChild(checkRow(date, it, large)));
  wrap.append(head, body);
  return wrap;
}

// ============================================================
// Render
// ============================================================
function renderTabs(): void {
  tabButtons.forEach((b) => {
    const active = b.dataset.tab === state.tab;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  panels.forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== state.tab));
  btnFab.classList.toggle('hidden', state.tab === 'record');
  const n = dueCount();
  countDue.textContent = n > 0 ? String(n) : '';
}

function renderToday(): void {
  const today = todayKey();
  todayDateEl.textContent = labelOf(today);
  streakNum.textContent = String(currentStreak(achievedOn));
  tipText.textContent = TIPS[hashString(today) % TIPS.length];

  const total = state.items.length;
  const rate = dayRate(today);
  const doneN = Math.round(rate * total);
  progressFill.style.width = `${Math.round(rate * 100)}%`;
  progressFill.classList.toggle('is-achieved', isAchieved(rate));
  const need = Math.max(0, Math.ceil(total * ACHIEVE_RATE - 1e-9) - doneN);
  progressText.textContent = total === 0
    ? '項目を追加すると、ここに今日の進み具合が出ます'
    : isAchieved(rate)
      ? `${doneN}/${total} できました。今日はととのった日です`
      : `${doneN}/${total} できました。あと${need}つで「ととのった日」`;
  btnQuick.disabled = itemsOf('out').length === 0;

  // そろそろの周期ケア
  const due = sortPeriodic(state.periodic).filter((p) => {
    const s = periodicInfo(p).status;
    return s === 'soon' || s === 'over';
  });
  todayDue.classList.toggle('hidden', due.length === 0);
  todayDueList.replaceChildren(...due.map((p) => periodicRow(p, true)));

  // チェックリスト
  const showEmpty = allLoaded() && total === 0;
  todayEmpty.classList.toggle('hidden', !showEmpty);
  btnSeed.disabled = state.pending.has('seed');
  todayGroups.replaceChildren(...TIMINGS
    .map((t) => ({ t, list: itemsOf(t) }))
    .filter((g) => g.list.length > 0)
    .map((g) => groupBlock(today, g.t, g.list)));

  renderLookMap();
  renderKaizen();
  renderDoudou();
  renderMirrorStatus();
}

// ============================================================
// 清潔感マップ（人がよく見る7か所）
// ============================================================
const PERIODIC_SHORT: Record<string, string> = {
  over: '周期ケア 過ぎています', soon: '周期ケア そろそろ', none: '周期ケア 未記録', ok: '周期ケア OK',
};

function lookRow(a: AreaSummary, focusId: string | null, theme: LookArea | null): HTMLElement {
  const li = document.createElement('li');
  const empty = a.score < 0;
  const good = !empty && (a.fresh || a.score >= LOOK_GOOD);
  li.className = `look__row${empty ? ' is-empty' : good ? ' is-good' : ' is-weak'}${a.def.id === focusId ? ' is-focus' : ''}`;

  const main = document.createElement('div');
  main.className = 'look__main';
  const head = document.createElement('div');
  head.className = 'look__head';
  head.appendChild(textEl('span', 'look__name', a.def.label));
  if (a.def.id === theme) head.firstElementChild?.appendChild(textEl('span', 'look__badge', '今月のテーマ'));

  if (empty) {
    head.appendChild(textEl('span', 'look__value', 'まだ点検なし'));
    main.append(head, textEl('p', 'look__hint', `人が見るのは：${a.def.hint}`));
    const lockKey = `look:${a.def.id}`;
    const { title, timing } = a.def.suggest;
    const add = button(`＋「${title}」を${TIMING_LABEL[timing]}に追加`, 'btn btn--ghost btn--sm look__add', () => {
      const uid = state.uid;
      if (!uid) return;
      void withLock(lockKey, () => createItem(uid, title, timing)).then((ok) => {
        if (ok) showToast(`「${title}」を${TIMING_LABEL[timing]}のチェックに追加しました`);
      });
    });
    add.disabled = state.pending.has(lockKey);
    main.appendChild(add);
    li.appendChild(main);
    return li;
  }

  const parts: string[] = [];
  if (a.fresh) parts.push('今日から');
  else if (a.rate !== null) parts.push(`${Math.round(a.rate * 100)}%`);
  if (a.periodicStatus) parts.push(PERIODIC_SHORT[a.periodicStatus]);
  head.appendChild(textEl('span', 'look__value', parts.join('・')));
  main.appendChild(head);

  const bar = document.createElement('div');
  bar.className = 'look__bar';
  const fill = document.createElement('span');
  fill.style.width = `${Math.round(Math.max(0, a.score) * 100)}%`;
  bar.appendChild(fill);
  main.appendChild(bar);

  const names = [...a.items.map((i) => i.title), ...a.periodic.map((p) => p.title)];
  main.appendChild(textEl('p', 'look__hint', names.join('・')));
  li.appendChild(main);
  return li;
}

function renderLookMap(): void {
  const show = allLoaded() && (state.items.length > 0 || state.periodic.length > 0);
  lookMap.classList.toggle('hidden', !show);
  if (!show) return;
  const list = summarizeAreas(state.items, state.periodic, state.days);
  const head = lookHeadline(list);
  lookHeadlineEl.textContent = head.text;
  lookHeadlineEl.className = `look__headline look__headline--${head.kind}`;
  const focusId = head.focus?.def.id ?? null;
  const theme = currentTheme();
  lookList.replaceChildren(...list.map((a) => lookRow(a, focusId, theme)));
  renderTheme(theme);
  renderSets();
}

const thisMonth = (): string => todayKey().slice(0, 7);

/** 今月のテーマ（先月以前に決めたものは無効） */
function currentTheme(): LookArea | null {
  const { focusMonth, focusArea } = state.meta;
  if (focusMonth !== thisMonth()) return null;
  return LOOK_AREAS.some((d) => d.id === focusArea) ? focusArea as LookArea : null;
}

function renderTheme(theme: LookArea | null): void {
  const head = document.createElement('div');
  head.className = 'look__theme-head';
  head.append(
    textEl('span', 'look__theme-label', '今月のテーマ'),
    textEl('span', 'look__theme-value', theme ? areaDef(theme).label : 'まだ決めていません'),
  );
  const chips = document.createElement('div');
  chips.className = 'chips look__theme-chips';
  const lockKey = 'theme';
  LOOK_AREAS.forEach((d) => {
    const active = theme === d.id;
    const b = button(d.label, `chip${active ? ' is-active' : ''}`, () => {
      const uid = state.uid;
      if (!uid) return;
      void withLock(lockKey, () => setFocus(uid, thisMonth(), active ? null : d.id)).then((ok) => {
        if (ok) showToast(active ? '今月のテーマを外しました' : `今月のテーマを「${d.label}」にしました`);
      });
    });
    b.setAttribute('aria-pressed', String(active));
    b.disabled = state.pending.has(lockKey);
    chips.appendChild(b);
  });
  const hint = textEl('p', 'look__theme-hint', theme
    ? `1か月は「${areaDef(theme).label}」にしぼりましょう。習慣になったら、来月は次の場所へ。`
    : '一度に一つずつ。1か月に1か所だけ選んで、習慣になってから次に進みます。');
  lookTheme.replaceChildren(head, chips, hint);
}

/** セットの中身がすべて入っているか */
const setApplied = (set: CareSet): boolean => buildSetPlan(set, state.items, state.periodic).length === 0;

function renderSets(): void {
  const title = textEl('h3', 'look-sets__title', 'セットでまとめて入れる');
  const cards = CARE_SETS.filter((set) => !set.stepOnly).map((set) => {
    const card = document.createElement('div');
    const applied = setApplied(set);
    card.className = `look-set${applied ? ' is-applied' : ''}`;
    card.append(textEl('p', 'look-set__name', set.name), textEl('p', 'look-set__lead', set.lead));
    const list = document.createElement('ul');
    list.className = 'look-set__items';
    set.daily.forEach((d) => list.appendChild(textEl('li', '', `${TIMING_LABEL[d.timing]}：${d.title}`)));
    set.periodic.forEach((p) => list.appendChild(textEl('li', '', `${p.intervalDays}日おき：${p.title}`)));
    card.appendChild(list);
    if (set.tools.length > 0) card.appendChild(textEl('p', 'look-set__tools', `あると便利：${set.tools.join('、')}`));
    if (set.note) card.appendChild(textEl('p', 'look-set__note', set.note));
    const lockKey = `set:${set.id}`;
    const btn = button(applied ? '入っています' : 'このセットを入れる', `btn btn--sm ${applied ? 'btn--ghost' : 'btn--primary'}`, () => confirmApplySet(set));
    btn.disabled = applied || state.pending.has(lockKey);
    card.appendChild(btn);
    return card;
  });
  lookSets.replaceChildren(title, ...cards);
}

function confirmApplySet(set: CareSet): void {
  const steps = buildSetPlan(set, state.items, state.periodic);
  if (steps.length === 0) return;
  askConfirm(`${set.name}を入れますか？`, describePlan(steps), async () => {
    const uid = state.uid;
    if (!uid) return;
    // 確認中に項目が変わっていても、最新の状態で作り直す
    const fresh = buildSetPlan(set, state.items, state.periodic);
    if (fresh.length === 0) return;
    const ok = await withLock(`set:${set.id}`, () => applyPlan(uid, fresh));
    if (ok) showToast(`${set.name}を入れました。「項目」と「周期ケア」で編集できます`);
  }, '入れる', false);
}

// ============================================================
// 見た目の改善ステップ
// ============================================================
let kaizenNoteDraft: { date: string; text: string } | null = null;

function renderKaizen(): void {
  const show = allLoaded() && state.uid !== null;
  kaizenEl.classList.toggle('hidden', !show);
  if (!show) return;
  // 入力中のメモは再描画で消さない
  const input = kaizenBody.querySelector<HTMLInputElement>('.kaizen__note-input');
  if (input && document.activeElement === input) return;

  const idx = state.meta.kaizenIndex;
  const lockKey = 'kaizen';
  const uid = state.uid as string;
  const order = document.createElement('ol');
  order.className = 'kaizen__order';
  KAIZEN_STEPS.forEach((st, i) => {
    const li = textEl('li', idx === null ? '' : i < idx ? 'is-done' : i === idx ? 'is-current' : '', `${st.title}：${st.focus}`);
    order.appendChild(li);
  });

  if (idx === null || idx >= KAIZEN_STEPS.length) {
    const finished = idx !== null;
    const start = button(finished ? '最初からもう一度' : `${KAIZEN_STEPS[0].title}から始める`, 'btn btn--primary btn--sm', () => {
      void withLock(lockKey, () => setKaizen(uid, 0, todayKey())).then((ok) => {
        if (ok) showToast(`「${KAIZEN_STEPS[0].title}」のステップを始めました`);
      });
    });
    start.disabled = state.pending.has(lockKey);
    kaizenBody.replaceChildren(
      textEl('p', 'kaizen__lead', finished ? '7つのステップを全部やりきりました。ここまで続けた手入れが、いちばんの自信になります。' : KAIZEN_LEAD),
      order,
      start,
    );
    return;
  }

  const step = KAIZEN_STEPS[idx];
  const today = todayKey();
  const startKey = state.meta.kaizenStart ?? today;
  const dayN = Math.max(1, daysBetween(startKey, today) + 1);
  const ready = dayN > KAIZEN_DAYS;

  const head = document.createElement('div');
  head.className = 'kaizen__head';
  head.append(
    textEl('span', 'kaizen__step', `ステップ ${idx + 1}/${KAIZEN_STEPS.length}`),
    textEl('span', 'kaizen__name', `${step.title}：${step.focus}`),
  );
  const bar = document.createElement('div');
  bar.className = 'kaizen__bar';
  const fill = document.createElement('span');
  fill.style.width = `${Math.min(100, Math.round((Math.min(dayN, KAIZEN_DAYS) / KAIZEN_DAYS) * 100))}%`;
  bar.appendChild(fill);
  const dayText = textEl('p', 'kaizen__days', ready
    ? `${KAIZEN_DAYS}日続きました。次のステップに進めます`
    : `${dayN}日目 / ${KAIZEN_DAYS}日（あと${KAIZEN_DAYS - dayN + 1}日）`);

  const guide = document.createElement('ol');
  guide.className = 'kaizen__guide';
  step.guide.forEach((g) => guide.appendChild(textEl('li', '', g)));

  const parts: HTMLElement[] = [head, bar, dayText, guide];
  if (step.tools?.length) parts.push(textEl('p', 'look-set__tools', `使うもの：${step.tools.join('、')}`));
  if (step.setId) {
    const set = careSet(step.setId);
    const applied = setApplied(set);
    const b = button(applied ? 'この手順は夜のチェックに入っています' : 'この手順を夜のチェックに入れる', `btn btn--sm ${applied ? 'btn--ghost' : 'btn--primary'}`, () => confirmApplySet(set));
    b.disabled = applied || state.pending.has(`set:${set.id}`);
    parts.push(b);
  }

  // 一言メモ
  const noteWrap = document.createElement('div');
  noteWrap.className = 'kaizen__note';
  const label = textEl('label', 'kaizen__note-label', `今日の${step.title}メモ（気づいたことを一言）`);
  const noteInput = document.createElement('input');
  noteInput.type = 'text';
  noteInput.maxLength = 200;
  noteInput.className = 'input kaizen__note-input';
  noteInput.id = 'kaizen-note';
  label.setAttribute('for', noteInput.id);
  const saved = state.days.get(today)?.note ?? '';
  noteInput.value = kaizenNoteDraft?.date === today ? kaizenNoteDraft.text : saved;
  noteInput.placeholder = '例：小鼻のテカりが少しおさまった';
  noteInput.addEventListener('input', () => { kaizenNoteDraft = { date: today, text: noteInput.value }; });
  guardImeEnter(noteInput);
  const noteLock = `note:${today}`;
  const saveNote = (): void => {
    const text = noteInput.value.trim();
    if (text === saved) return;
    void withLock(noteLock, () => setNote(uid, today, text)).then((ok) => {
      if (ok) {
        kaizenNoteDraft = null;
        showToast(text ? 'メモを保存しました' : 'メモを消しました');
      }
    });
  };
  noteInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.defaultPrevented) {
      e.preventDefault();
      saveNote();
    }
  });
  const saveBtn = button('保存', 'btn btn--ghost btn--sm', saveNote);
  saveBtn.disabled = state.pending.has(noteLock);
  const row = document.createElement('div');
  row.className = 'kaizen__note-row';
  row.append(noteInput, saveBtn);
  noteWrap.append(label, row);
  const recent = Array.from(state.days.values())
    .filter((d) => d.note && d.date >= startKey && d.date !== today)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 3);
  if (recent.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'kaizen__notes';
    recent.forEach((d) => ul.appendChild(textEl('li', '', `${shortDate(d.date)}　${d.note}`)));
    noteWrap.appendChild(ul);
  }
  parts.push(noteWrap);

  // 次へ
  const isLast = idx === KAIZEN_STEPS.length - 1;
  const nextLabel = isLast ? 'すべてのステップを終える' : `次の「${KAIZEN_STEPS[idx + 1].title}」へ進む`;
  const next = button(nextLabel, `btn btn--sm ${ready ? 'btn--primary' : 'btn--ghost'} kaizen__next`, () => {
    const go = async (): Promise<void> => {
      const ok = await withLock(lockKey, () => setKaizen(uid, idx + 1, todayKey()));
      if (ok) showToast(isLast ? '7つのステップをやりきりました' : `「${KAIZEN_STEPS[idx + 1].title}」のステップを始めました`);
    };
    if (ready) void go();
    else askConfirm('次のステップに進みますか？', `「${step.title}」はまだ${dayN}日目です。2週間続けてから進むと、習慣になりやすくなります。`, go, '進む', false);
  });
  next.disabled = state.pending.has(lockKey);
  parts.push(next);

  const rest = KAIZEN_STEPS.slice(idx + 1).map((st) => st.title);
  if (rest.length > 0) parts.push(textEl('p', 'kaizen__rest', `このあと：${rest.join(' → ')}`));

  kaizenBody.replaceChildren(...parts);
}

// ============================================================
// 鏡の前で1分
// ============================================================
const mirrorDone = (key: string): boolean => state.days.get(key)?.mirror !== undefined;

function renderMirrorStatus(): void {
  const today = todayKey();
  const streak = currentStreak(mirrorDone);
  const doneToday = mirrorDone(today);
  const counts = new Map<string, number>();
  for (let i = 0; i < 30; i++) {
    state.days.get(addDays(today, -i))?.mirror?.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
  }
  const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
  const topStep = top ? MIRROR_STEPS.find((s) => s.id === top[0]) : undefined;
  const parts: string[] = [];
  if (doneToday) parts.push(streak > 1 ? `今日の鏡の時間はできました。${streak}日続いています` : '今日の鏡の時間はできました');
  else if (streak > 0) parts.push(`鏡の習慣 ${streak}日続いています。今日はまだです`);
  else parts.push(MIRROR_HINT);
  if (topStep && top[1] >= 2) parts.push(`よく直すところ：${topStep.title}（30日で${top[1]}回）`);
  mirrorStatus.textContent = parts.join('　');
  btnMirror.classList.toggle('is-done', doneToday);
}

function buildMirrorModal(): void {
  let idx = 0;
  const fixed: string[] = [];
  checkModalTitle.textContent = '鏡の前で1分';
  checkModalSub.textContent = '上から順に1か所ずつ。直したら「直した」、大丈夫なら「OK」。';

  const show = (): void => {
    if (idx >= MIRROR_STEPS.length) {
      finish();
      return;
    }
    const step = MIRROR_STEPS[idx];
    const bar = document.createElement('div');
    bar.className = 'mirror__bar';
    const fill = document.createElement('span');
    fill.style.width = `${Math.round((idx / MIRROR_STEPS.length) * 100)}%`;
    bar.appendChild(fill);
    const count = textEl('p', 'mirror__count', `${idx + 1} / ${MIRROR_STEPS.length}`);
    const title = textEl('p', 'mirror__title', step.title);
    const look = textEl('p', 'mirror__look', step.look);
    const actions = document.createElement('div');
    actions.className = 'mirror__actions';
    actions.append(
      button('直した', 'btn btn--ghost', () => { fixed.push(step.id); idx++; show(); }),
      button('OK', 'btn btn--primary', () => { idx++; show(); }),
    );
    checkModalBody.replaceChildren(bar, count, title, look, actions);
  };

  const finish = (): void => {
    const uid = state.uid;
    const today = todayKey();
    const names = fixed.map((id) => MIRROR_STEPS.find((s) => s.id === id)?.title ?? '').filter(Boolean);
    const msg = textEl('p', 'mirror__title', 'ととのいました');
    const sub = textEl('p', 'mirror__look', names.length > 0
      ? `今日直したところ：${names.join('・')}`
      : '直すところはありませんでした。いい状態です');
    checkModalBody.replaceChildren(msg, sub);
    if (!uid) return;
    void withLock(`mirror:${today}`, () => setMirror(uid, today, fixed)).then((ok) => {
      if (ok) {
        const streak = currentStreak(mirrorDone);
        checkModalBody.appendChild(textEl('p', 'mirror__streak', streak > 1 ? `鏡の習慣 ${streak}日続いています` : '鏡の習慣、今日からスタートです'));
      }
    });
  };

  show();
}

// ============================================================
// 堂々と見せる練習
// ============================================================
let firstDraft: { intro: string; meeting: string } | null = null;

function renderDoudou(): void {
  const show = allLoaded() && state.uid !== null;
  doudouEl.classList.toggle('hidden', !show);
  if (!show) return;
  // 入力中は再描画で消さない
  if (doudouBody.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;

  const uid = state.uid as string;
  const today = todayKey();
  const doneSet = state.days.get(today)?.practice ?? new Set<string>();
  const doneN = PRACTICES.filter((p) => doneSet.has(p.id)).length;

  const head = textEl('p', 'doudou__count', doneN === 0
    ? '今日から試せる小さな練習です。できたものをタップ'
    : doneN === PRACTICES.length ? `今日は${doneN}つ全部できました` : `今日できた練習 ${doneN}/${PRACTICES.length}`);

  const list = document.createElement('div');
  list.className = 'doudou__list';
  PRACTICES.forEach((p) => {
    const done = doneSet.has(p.id);
    const lockKey = `practice:${today}:${p.id}`;
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `check doudou__row${done ? ' is-done' : ''}`;
    row.setAttribute('role', 'checkbox');
    row.setAttribute('aria-checked', String(done));
    row.disabled = state.pending.has(lockKey);
    const box = document.createElement('span');
    box.className = 'check__box';
    box.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'doudou__text';
    const titleLine = textEl('span', 'doudou__title', p.title);
    titleLine.appendChild(textEl('span', 'doudou__scene', p.scenes));
    text.append(titleLine, textEl('span', 'doudou__how', p.how));
    row.append(box, text);
    row.addEventListener('click', () => {
      void withLock(lockKey, () => setPractice(uid, today, p.id, !done));
    });
    list.appendChild(row);
  });

  // 最初の一言
  const first = document.createElement('div');
  first.className = 'doudou__first';
  first.appendChild(textEl('p', 'kaizen__note-label', '最初の一言を決めておく'));
  const mkInput = (id: string, label: string, value: string, placeholder: string): HTMLInputElement => {
    const wrap = document.createElement('div');
    wrap.className = 'doudou__field';
    const lab = textEl('label', 'doudou__field-label', label);
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 200;
    input.id = id;
    input.className = 'kaizen__note-input';
    input.value = value;
    input.placeholder = placeholder;
    lab.setAttribute('for', id);
    guardImeEnter(input);
    wrap.append(lab, input);
    first.appendChild(wrap);
    return input;
  };
  const intro = mkInput('first-intro', '初対面（名前＋一言）', firstDraft?.intro ?? state.meta.firstIntro, '例：山田です。週末はよく走っています');
  const meeting = mkInput('first-meeting', '会議の最初の発言', firstDraft?.meeting ?? state.meta.firstMeeting, '例：結論から言うと、来週に間に合います');
  const keepDraft = (): void => { firstDraft = { intro: intro.value, meeting: meeting.value }; };
  intro.addEventListener('input', keepDraft);
  meeting.addEventListener('input', keepDraft);
  const saveFirst = (): void => {
    const a = intro.value.trim();
    const b = meeting.value.trim();
    if (a === state.meta.firstIntro && b === state.meta.firstMeeting) return;
    void withLock('first-lines', () => setFirstLines(uid, a, b)).then((ok) => {
      if (ok) {
        firstDraft = null;
        showToast('最初の一言を保存しました');
      }
    });
  };
  [intro, meeting].forEach((el) => el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.defaultPrevented) {
      e.preventDefault();
      saveFirst();
    }
  }));
  const saveBtn = button('保存', 'btn btn--ghost btn--sm', saveFirst);
  saveBtn.disabled = state.pending.has('first-lines');
  first.appendChild(saveBtn);

  const calm = button('緊張したときに（呼吸ガイド）', 'quick-btn quick-btn--sub doudou__calm', () => openCheckModal({ kind: 'calm' }));
  const note = textEl('p', 'look__note', '練習のチェックは「ととのった日」の割合には入りません。姿勢や表情は「見た目の改善ステップ」で扱います。');
  doudouBody.replaceChildren(head, list, calm, first, note);
}

// 呼吸ガイド（4秒吸って7秒で吐くを2回）
let breathTimer: number | null = null;

function stopBreath(): void {
  if (breathTimer !== null) window.clearInterval(breathTimer);
  breathTimer = null;
}

function buildCalmModal(): void {
  stopBreath();
  checkModalTitle.textContent = '緊張したときに';
  checkModalSub.textContent = 'その場でできる3つ。まずは長く吐く呼吸から。';
  const circle = document.createElement('div');
  circle.className = 'breath__circle';
  const phase = textEl('p', 'breath__phase', `${BREATH.inhale}秒吸って、${BREATH.exhale}秒で吐く。これを${BREATH.rounds}回`);
  const count = textEl('p', 'breath__count', '');
  const start = button('呼吸ガイドを始める', 'btn btn--primary', () => runBreath());
  const guide = document.createElement('div');
  guide.className = 'breath';
  guide.append(circle, phase, count, start);

  const tips = document.createElement('ul');
  tips.className = 'calm__tips';
  CALM_TIPS.forEach((t) => {
    const li = document.createElement('li');
    li.append(textEl('span', 'calm__tip-title', t.title), textEl('span', 'calm__tip-how', t.how));
    tips.appendChild(li);
  });
  checkModalBody.replaceChildren(guide, tips);

  function runBreath(): void {
    stopBreath();
    start.disabled = true;
    let round = 1;
    let inhale = true;
    let left = BREATH.inhale;
    const show = (): void => {
      circle.style.transitionDuration = `${inhale ? BREATH.inhale : BREATH.exhale}s`;
      circle.classList.toggle('is-in', inhale);
      phase.textContent = `${round}回目：${inhale ? '鼻から吸う' : 'ゆっくり吐く'}`;
      count.textContent = String(left);
    };
    show();
    breathTimer = window.setInterval(() => {
      left--;
      if (left > 0) {
        count.textContent = String(left);
        return;
      }
      if (inhale) {
        inhale = false;
        left = BREATH.exhale;
      } else if (round < BREATH.rounds) {
        round++;
        inhale = true;
        left = BREATH.inhale;
      } else {
        stopBreath();
        circle.classList.remove('is-in');
        phase.textContent = 'おつかれさまでした。話すときは、ゆっくりめに';
        count.textContent = '';
        start.textContent = 'もう一度';
        start.disabled = false;
        return;
      }
      show();
    }, 1000);
  }
}


// ============================================================
// 続けられた手入れ（直近30日のチェック回数）
// ============================================================
const KEEP_DAYS = 30;

function renderKeep(): void {
  const today = todayKey();
  const counts = new Map<string, number>();
  for (let i = 0; i < KEEP_DAYS; i++) {
    state.days.get(addDays(today, -i))?.done.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
  }
  const rows = state.items
    .map((it) => ({ it, n: counts.get(it.id) ?? 0 }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || a.it.createdAt - b.it.createdAt)
    .slice(0, 5);
  const periodicDone = state.periodic.filter((p) => p.lastDone && p.lastDone > addDays(today, -KEEP_DAYS)).length;
  if (rows.length === 0) {
    keepList.replaceChildren(textEl('p', 'keep__empty', 'チェックすると、ここに続けられた手入れが並びます。'));
    return;
  }
  const total = Array.from(counts.values()).reduce((a, b) => a + b, 0);
  const summary = textEl('p', 'keep__summary', `直近30日で手入れを${total}回${periodicDone > 0 ? `、周期ケアを${periodicDone}種類` : ''}続けられました`);
  const list = document.createElement('ol');
  list.className = 'keep__list';
  rows.forEach(({ it, n }) => {
    const li = document.createElement('li');
    li.className = 'keep__row';
    li.append(textEl('span', 'keep__title', it.title), textEl('span', 'keep__count', `${n}回`));
    list.appendChild(li);
  });
  keepList.replaceChildren(summary, list);
}

function periodicRow(item: PeriodicItem, compact = false): HTMLElement {
  const info = periodicInfo(item);
  const row = document.createElement('div');
  row.className = `periodic periodic--${info.status}${compact ? ' periodic--compact' : ''}`;

  const main = document.createElement('div');
  main.className = 'periodic__main';
  main.appendChild(textEl('p', 'periodic__title', item.title));
  main.appendChild(textEl('p', 'periodic__status', periodicLabel(info, item)));
  if (!compact) {
    const meta = item.lastDone
      ? `${item.intervalDays}日おき・前回 ${shortDate(item.lastDone)}・次回目安 ${shortDate(info.nextKey ?? item.lastDone)}`
      : `${item.intervalDays}日おき`;
    main.appendChild(textEl('p', 'periodic__meta', meta));
  }

  if (!compact && info.status !== 'none') {
    const bar = document.createElement('div');
    bar.className = 'periodic__bar';
    const fill = document.createElement('div');
    fill.className = 'periodic__fill';
    fill.style.width = `${Math.min(100, Math.round((info.elapsed / item.intervalDays) * 100))}%`;
    bar.appendChild(fill);
    main.appendChild(bar);
  }

  const actions = document.createElement('div');
  actions.className = 'periodic__actions';
  const lockKey = `periodic:${item.id}`;
  const doneToday = item.lastDone === todayKey();
  const doneBtn = button(doneToday ? '今日やった' : 'やった', 'btn btn--primary btn--sm', () => {
    const uid = state.uid;
    if (!uid || doneToday) return;
    void withLock(lockKey, () => markPeriodicDone(uid, item.id, todayKey())).then((ok) => {
      if (ok) showToast(`「${item.title}」を記録しました。日付は「編集」から直せます`);
    });
  });
  doneBtn.disabled = doneToday || state.pending.has(lockKey);
  actions.appendChild(doneBtn);
  if (!compact) {
    actions.appendChild(button('編集', 'btn btn--ghost btn--sm', () => openPeriodicModal(item)));
  }
  row.append(main, actions);
  return row;
}

function renderPeriodic(): void {
  const list = sortPeriodic(state.periodic);
  periodicList.replaceChildren(...list.map((p) => periodicRow(p)));
  periodicEmpty.classList.toggle('hidden', !(state.loaded.periodic && list.length === 0));
}

function renderRecord(): void {
  const keys = Array.from(state.days.keys());
  statStreak.textContent = String(currentStreak(achievedOn));
  statBest.textContent = String(Math.max(bestStreak([...keys, todayKey()], achievedOn), currentStreak(achievedOn)));

  const { viewYear: y, viewMonth: m } = state;
  calendarTitle.textContent = `${y}年${m + 1}月`;
  const today = todayKey();
  const nDays = daysInMonth(y, m);
  const firstDow = new Date(y, m, 1).getDay();
  const cells: HTMLElement[] = [];
  for (let i = 0; i < firstDow; i++) {
    const blank = document.createElement('span');
    blank.className = 'calendar__cell is-blank';
    cells.push(blank);
  }
  let achievedDays = 0;
  let rateSum = 0;
  let countedDays = 0;
  for (let d = 1; d <= nDays; d++) {
    const key = dateKey(new Date(y, m, d));
    const rate = dayRate(key);
    const future = key > today;
    if (!future) {
      countedDays++;
      rateSum += rate;
      if (isAchieved(rate)) achievedDays++;
    }
    const level = rate <= 0 ? 0 : isAchieved(rate) ? 3 : rate >= 0.5 ? 2 : 1;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = `calendar__cell lv--${level}${key === today ? ' is-today' : ''}`;
    cell.textContent = String(d);
    cell.disabled = future;
    cell.setAttribute('aria-label', `${labelOf(key)} チェック率${Math.round(rate * 100)}%`);
    cell.addEventListener('click', () => openCheckModal({ kind: 'day', date: key }));
    cells.push(cell);
  }
  calendarGrid.replaceChildren(...cells);
  const isCurrent = y === now.getFullYear() && m === now.getMonth();
  btnNextMonth.disabled = isCurrent || new Date(y, m + 1, 1) > new Date();
  statMonth.textContent = String(achievedDays);
  renderYearMap();
  renderKeep();
  statRate.textContent = `${countedDays ? Math.round((rateSum / countedDays) * 100) : 0}%`;
}

const yearHeatmap = $('year-heatmap');

/** 直近1年のヒートマップ。濃さはチェック率（ととのった日＝7割以上で3、全部できた日で4） */
function renderYearMap(): void {
  const today = todayKey();
  const levelOf = (key: string): HeatLevel => {
    const rate = dayRate(key);
    if (rate <= 0) return 0;
    if (rate >= 1 - 1e-9) return 4;
    if (isAchieved(rate)) return 3;
    return rate >= 0.5 ? 2 : 1;
  };
  const { days, best } = summarizeWeeks(buildWeeks(today, YEAR_WEEKS), (key) => isAchieved(dayRate(key)));
  renderYearHeatmap(yearHeatmap, {
    today,
    levelOf,
    labelOf: (key) => {
      const rate = dayRate(key);
      if (rate <= 0) return `${labelOf(key)} 記録なし`;
      return `${labelOf(key)} チェック率${Math.round(rate * 100)}%${isAchieved(rate) ? '（ととのった日）' : ''}`;
    },
    summary: days > 0 ? `この1年でととのった日 ${days}日・いちばん長い連続 ${best}日` : 'まだととのった日はありません',
  });
}

function renderItems(): void {
  itemsGroups.replaceChildren(...TIMINGS.map((t) => {
    const wrap = document.createElement('div');
    wrap.className = `check-group item-group check-group--${t}`;
    const list = itemsOf(t);
    const head = document.createElement('div');
    head.className = 'check-group__head';
    head.append(
      textEl('h3', 'check-group__title', TIMING_LABEL[t]),
      button('＋ 追加', 'btn btn--ghost btn--sm', () => openItemModal(null, t)),
    );
    wrap.appendChild(head);
    if (list.length === 0) {
      wrap.appendChild(textEl('p', 'item-group__empty', 'まだ項目がありません'));
    }
    list.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'item-row';
      const titleWrap = document.createElement('span');
      titleWrap.className = 'item-row__title';
      titleWrap.appendChild(document.createTextNode(it.title));
      const area = areaOf(it.title);
      if (area) titleWrap.appendChild(textEl('span', 'look-tag', areaDef(area).label));
      row.appendChild(titleWrap);
      const actions = document.createElement('div');
      actions.className = 'item-row__actions';
      actions.append(
        button('編集', 'btn btn--ghost btn--sm', () => openItemModal(it)),
        button('削除', 'btn btn--ghost btn--sm is-danger', () => confirmDeleteItem(it)),
      );
      row.appendChild(actions);
      wrap.appendChild(row);
    });
    return wrap;
  }));
}

function renderCheckModal(): void {
  const mode = state.checkMode;
  if (!mode || mode.kind === 'calm' || mode.kind === 'mirror') return;
  if (mode.kind === 'night') {
    const rows = nightBeforeItems(state.periodic);
    checkModalTitle.textContent = '大事な日の前の晩';
    checkModalSub.textContent = '仕事や面接の前の晩は、この3つだけ先に。当日の朝は外出前クイック点検で足ります。';
    const found = rows.filter((r) => r.item);
    if (found.length === 0) {
      const set = CARE_SETS[0];
      checkModalBody.replaceChildren(
        textEl('p', 'empty-state', `「${set.name}」を入れると、ここに爪・シャツのシワ・靴の3つが並びます。`),
        button('セットを見る', 'btn btn--primary', () => {
          closeCheckModal();
          state.tab = 'today';
          renderTabs();
          lookSets.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }),
      );
      return;
    }
    checkModalBody.replaceChildren(...rows.map((r) => (r.item
      ? periodicRow(r.item, true)
      : textEl('p', 'night__missing', `${r.label}：周期ケアにまだありません`))));
    return;
  }
  if (mode.kind === 'quick') {
    const today = todayKey();
    const list = itemsOf('out');
    const doneN = list.filter((i) => isDone(today, i.id)).length;
    checkModalTitle.textContent = '外出前クイック点検';
    checkModalSub.textContent = list.length > 0 && doneN === list.length
      ? 'ばっちりです。いってらっしゃい！'
      : `鏡の前で上から順に確認しましょう（${doneN}/${list.length}）`;
    checkModalBody.replaceChildren(...list.map((it) => checkRow(today, it, true)));
    return;
  }
  const { date } = mode;
  checkModalTitle.textContent = labelOf(date);
  checkModalSub.textContent = `チェック率 ${Math.round(dayRate(date) * 100)}%${achievedOn(date) ? '・ととのった日' : ''}`;
  if (state.items.length === 0) {
    checkModalBody.replaceChildren(textEl('p', 'empty-state', 'チェック項目がありません。'));
    return;
  }
  checkModalBody.replaceChildren(...TIMINGS
    .map((t) => ({ t, list: itemsOf(t) }))
    .filter((g) => g.list.length > 0)
    .map((g) => groupBlock(date, g.t, g.list)));
}

// ランク（称号）。記録がすべて読み込まれてから判定する（読み込み前の0件で保存してしまわないため）
function renderRank(): void {
  const box = document.getElementById('rank-box');
  if (!box || !state.uid || !allLoaded()) return;
  const r = computeRank(state.days, achievedOn);
  renderRankCard(box, r, XP_HINT);
  announceRankUp(`totonoe-rank-${state.uid}`, r, true, `Lv.${r.level} になりました。毎日のととのえが、ちゃんと積み上がっています。`);
}

function renderAll(): void {
  renderRank();
  renderTabs();
  renderToday();
  renderPeriodic();
  renderRecord();
  renderItems();
  renderCheckModal();
}

// ============================================================
// Item modal
// ============================================================
function renderTimingSelect(): void {
  itemTiming.replaceChildren(...TIMINGS.map((t) => {
    const b = button(TIMING_LABEL[t], `segmented__btn${state.itemTiming === t ? ' is-active' : ''}`, () => {
      state.itemTiming = t;
      renderTimingSelect();
    });
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(state.itemTiming === t));
    return b;
  }));
}

function openItemModal(item: CareItem | null, timing?: Timing): void {
  state.editingItemId = item?.id ?? null;
  state.itemTiming = item?.timing ?? timing ?? 'morning';
  itemModalTitle.textContent = item ? '項目を編集' : '項目を追加';
  inputItemTitle.value = item?.title ?? '';
  renderTimingSelect();
  openOverlay(itemOverlay);
  inputItemTitle.focus();
}

function closeItemModal(): void {
  state.editingItemId = null;
  closeOverlay(itemOverlay);
}

itemForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid) return;
  const title = inputItemTitle.value.trim();
  if (!title) {
    showToast('項目名を入力してください');
    inputItemTitle.focus();
    return;
  }
  if (btnItemSubmit.disabled) return;
  btnItemSubmit.disabled = true;
  const id = state.editingItemId;
  const timing = state.itemTiming;
  try {
    if (id) await updateItem(uid, id, title, timing);
    else await createItem(uid, title, timing);
    closeItemModal();
    showToast(id ? '項目を更新しました' : '項目を追加しました');
  } catch (err) {
    console.error(err);
    showToast('保存に失敗しました。通信環境を確認してください');
  } finally {
    btnItemSubmit.disabled = false;
  }
});

function confirmDeleteItem(item: CareItem): void {
  askConfirm('項目を削除しますか？', `「${item.title}」を削除します。これまでの記録の達成率はそのまま残ります。`, async () => {
    const uid = state.uid;
    if (!uid) return;
    const ok = await withLock(`item:${item.id}`, () => deleteItem(uid, item.id), '削除に失敗しました');
    if (ok) showToast('削除しました');
  });
}

// ============================================================
// Periodic modal
// ============================================================
function renderIntervalChips(): void {
  const current = Number(inputPeriodicInterval.value);
  periodicIntervals.replaceChildren(...INTERVAL_OPTIONS.map((n) =>
    button(`${n}日`, `chip${current === n ? ' is-active' : ''}`, () => {
      inputPeriodicInterval.value = String(n);
      renderIntervalChips();
    })));
}

let periodicDeleteBtn: HTMLButtonElement | null = null;

function openPeriodicModal(item: PeriodicItem | null): void {
  state.editingPeriodicId = item?.id ?? null;
  periodicModalTitle.textContent = item ? '周期ケアを編集' : '周期ケアを追加';
  inputPeriodicTitle.value = item?.title ?? '';
  inputPeriodicInterval.value = String(item?.intervalDays ?? 14);
  inputPeriodicLast.value = item?.lastDone ?? '';
  inputPeriodicLast.max = todayKey();
  renderIntervalChips();
  // 編集時のみ削除ボタンを出す
  periodicDeleteBtn?.remove();
  periodicDeleteBtn = null;
  if (item) {
    periodicDeleteBtn = button('削除', 'btn btn--ghost is-danger modal__delete', () => {
      closePeriodicModal();
      askConfirm('周期ケアを削除しますか？', `「${item.title}」を削除します。元に戻せません。`, async () => {
        const uid = state.uid;
        if (!uid) return;
        const ok = await withLock(`periodic:${item.id}`, () => deletePeriodic(uid, item.id), '削除に失敗しました');
        if (ok) showToast('削除しました');
      });
    });
    periodicForm.querySelector('.modal__actions')?.prepend(periodicDeleteBtn);
  }
  openOverlay(periodicOverlay);
  inputPeriodicTitle.focus();
}

function closePeriodicModal(): void {
  state.editingPeriodicId = null;
  closeOverlay(periodicOverlay);
}

inputPeriodicInterval.addEventListener('input', renderIntervalChips);

// 変換確定のEnterで保存されてしまわないようにする
guardImeEnter(inputPeriodicTitle);
guardImeEnter(inputItemTitle);

periodicForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const uid = state.uid;
  if (!uid) return;
  const title = inputPeriodicTitle.value.trim();
  const interval = Math.floor(Number(inputPeriodicInterval.value));
  const last = inputPeriodicLast.value;
  if (!title) {
    showToast('ケアの名前を入力してください');
    inputPeriodicTitle.focus();
    return;
  }
  if (!Number.isFinite(interval) || interval < 1 || interval > 365) {
    showToast('日数は1〜365で入力してください');
    inputPeriodicInterval.focus();
    return;
  }
  if (last && (!/^\d{4}-\d{2}-\d{2}$/.test(last) || last > todayKey())) {
    showToast('最後にやった日は今日以前の日付にしてください');
    return;
  }
  if (btnPeriodicSubmit.disabled) return;
  btnPeriodicSubmit.disabled = true;
  const id = state.editingPeriodicId;
  try {
    if (id) await updatePeriodic(uid, id, title, interval, last || null);
    else await createPeriodic(uid, title, interval, last || null);
    closePeriodicModal();
    showToast(id ? '更新しました' : '周期ケアを追加しました');
  } catch (err) {
    console.error(err);
    showToast('保存に失敗しました。通信環境を確認してください');
  } finally {
    btnPeriodicSubmit.disabled = false;
  }
});

// ============================================================
// Check modal
// ============================================================
function openCheckModal(mode: CheckMode): void {
  state.checkMode = mode;
  if (mode.kind === 'calm') buildCalmModal();
  if (mode.kind === 'mirror') buildMirrorModal();
  renderCheckModal();
  openOverlay(checkOverlay);
}

function closeCheckModal(): void {
  stopBreath();
  state.checkMode = null;
  closeOverlay(checkOverlay);
}

// ============================================================
// Events
// ============================================================
tabButtons.forEach((b) => b.addEventListener('click', () => {
  state.tab = (b.dataset.tab as Tab) ?? 'today';
  renderTabs();
  window.scrollTo({ top: 0 });
}));

btnFab.addEventListener('click', () => {
  if (state.tab === 'periodic') openPeriodicModal(null);
  else openItemModal(null);
});
btnAddItemInline.addEventListener('click', () => openItemModal(null));
btnQuick.addEventListener('click', () => openCheckModal({ kind: 'quick' }));
btnNight.addEventListener('click', () => openCheckModal({ kind: 'night' }));
btnMirror.addEventListener('click', () => openCheckModal({ kind: 'mirror' }));

btnSeed.addEventListener('click', async () => {
  const uid = state.uid;
  if (!uid || state.items.length > 0) return;
  // 周期ケアがすでにあるなら、同じ名前のものは入れない
  const existing = new Set(state.periodic.map((p) => p.title));
  const periodic = DEFAULT_PERIODIC.filter((p) => !existing.has(p.title));
  const ok = await withLock('seed', () => seedTemplates(uid, DEFAULT_ITEMS, periodic));
  if (ok) showToast('おすすめの項目を追加しました。「項目」タブで編集できます');
});

function shiftMonth(delta: number): void {
  const d = new Date(state.viewYear, state.viewMonth + delta, 1);
  if (d > new Date()) return;
  state.viewYear = d.getFullYear();
  state.viewMonth = d.getMonth();
  renderRecord();
}
btnPrevMonth.addEventListener('click', () => shiftMonth(-1));
btnNextMonth.addEventListener('click', () => shiftMonth(1));

$('btn-item-close').addEventListener('click', closeItemModal);
$('btn-item-cancel').addEventListener('click', closeItemModal);
$('btn-periodic-close').addEventListener('click', closePeriodicModal);
$('btn-periodic-cancel').addEventListener('click', closePeriodicModal);
$('btn-check-close').addEventListener('click', closeCheckModal);
$('btn-check-done').addEventListener('click', closeCheckModal);

btnConfirmCancel.addEventListener('click', () => {
  state.confirmAction = null;
  closeOverlay(confirmOverlay);
});
btnConfirmOk.addEventListener('click', async () => {
  const action = state.confirmAction;
  state.confirmAction = null;
  closeOverlay(confirmOverlay);
  if (action) await action();
});

// 背景クリック・Escで閉じる（確認ダイアログを最優先）
const overlayClosers: [HTMLElement, () => void][] = [
  [confirmOverlay, () => { state.confirmAction = null; closeOverlay(confirmOverlay); }],
  [itemOverlay, closeItemModal],
  [periodicOverlay, closePeriodicModal],
  [checkOverlay, closeCheckModal],
  [feedbackOverlay, () => closeOverlay(feedbackOverlay)],
];
overlayClosers.forEach(([overlay, close]) => {
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = overlayClosers.find(([o]) => o.classList.contains('is-open'));
  if (open) open[1]();
});

// Feedback
feedbackBtn.addEventListener('click', () => {
  openOverlay(feedbackOverlay);
  inputFeedbackMessage.focus();
});
btnFeedbackClose.addEventListener('click', () => closeOverlay(feedbackOverlay));
btnFeedbackSend.addEventListener('click', async () => {
  const message = inputFeedbackMessage.value.trim();
  if (!message) {
    showToast('メッセージを入力してください');
    return;
  }
  if (btnFeedbackSend.disabled) return;
  btnFeedbackSend.disabled = true;
  btnFeedbackSend.textContent = '送信中…';
  const ok = await submitFeedback(message);
  btnFeedbackSend.disabled = false;
  btnFeedbackSend.textContent = '送信する';
  if (ok) {
    inputFeedbackMessage.value = '';
    closeOverlay(feedbackOverlay);
    showToast('送信しました。ありがとうございます！');
  } else {
    showToast('送信に失敗しました。時間をおいて再度お試しください');
  }
});

// 日付が変わったら表示を更新（開きっぱなし対策）
let lastDay = todayKey();
window.setInterval(() => {
  const t = todayKey();
  if (t !== lastDay) {
    lastDay = t;
    renderAll();
  }
}, 60000);

// ============================================================
// Auth
// ============================================================
btnGoogleLogin.addEventListener('click', async () => {
  if (btnGoogleLogin.disabled) return;
  btnGoogleLogin.disabled = true;
  try {
    await loginWithGoogle();
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      console.error(err);
      showToast('ログインに失敗しました。もう一度お試しください');
    }
  } finally {
    btnGoogleLogin.disabled = false;
  }
});

let loggingOut = false;
btnLogout.addEventListener('click', async () => {
  if (loggingOut) return;
  loggingOut = true;
  try {
    // この端末に前の人の通知が届き続けないよう、ログアウトの前に通知の登録を外す
    if (state.uid) await forgetPushOnLogout(db, state.uid);
    await logout();
  } catch (err) {
    console.error(err);
    showToast('ログアウトに失敗しました');
  } finally {
    loggingOut = false;
  }
});

const onLoadError = (err: Error): void => {
  console.error(err);
  showToast('データの読み込みに失敗しました。再読み込みしてください');
};

let unmountPush: (() => void) | null = null;

function onLogin(user: User): void {
  state.uid = user.uid;
  loginScreen.classList.add('hidden');
  appEl.classList.remove('hidden');
  userInfo.classList.remove('hidden');
  userAvatar.src = user.photoURL ?? '';
  userAvatar.classList.toggle('hidden', !user.photoURL);
  userAvatar.alt = user.displayName ?? '';
  userName.textContent = user.displayName ?? '';
  state.unsubscribes = [
    subscribeItems(user.uid, (items) => {
      state.items = items;
      state.loaded.items = true;
      renderAll();
    }, onLoadError),
    subscribePeriodic(user.uid, (list) => {
      state.periodic = list;
      state.loaded.periodic = true;
      renderAll();
    }, onLoadError),
    subscribeDays(user.uid, (days) => {
      state.days = days;
      state.loaded.days = true;
      renderAll();
    }, onLoadError),
    subscribeMeta(user.uid, (meta) => {
      state.meta = meta;
      renderAll();
    }, onLoadError),
  ];
  unmountPush?.();
  unmountPush = mountPushPanel({
    box: pushBox,
    db,
    user,
    description: '毎晩21時ごろ、今日のチェックや夜のチェックがまだのときにお知らせします。',
    onTrack: (name) => track(name),
  });
  renderAll();
}

function onLogout(): void {
  state.unsubscribes.forEach((u) => u());
  state.unsubscribes = [];
  unmountPush?.();
  unmountPush = null;
  state.uid = null;
  state.items = [];
  state.periodic = [];
  state.days = new Map();
  state.meta = { focusMonth: null, focusArea: null, kaizenIndex: null, kaizenStart: null, firstIntro: '', firstMeeting: '' };
  state.loaded = { items: false, periodic: false, days: false };
  [itemOverlay, periodicOverlay, checkOverlay, confirmOverlay].forEach(closeOverlay);
  state.checkMode = null;
  appEl.classList.add('hidden');
  loginScreen.classList.remove('hidden');
  userInfo.classList.add('hidden');
}

onAuthChange((user) => (user ? onLogin(user) : onLogout()));

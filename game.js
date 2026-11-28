const TOTAL = 10;
const KEY = "kumon-rush-scores-v2";

const home = document.getElementById("home");
const play = document.getElementById("play");
const scoresEl = document.getElementById("scores");
const emptyEl = document.getElementById("empty");
const progressEl = document.getElementById("progress");
const clockEl = document.getElementById("clock");
const sumEl = document.getElementById("sum");
const choicesEl = document.getElementById("choices");
const pauseEl = document.getElementById("pause");
const catsEl = document.getElementById("cats");
const countEl = document.getElementById("count");
const quitEl = document.getElementById("quit");
const nowEl = document.getElementById("now");
const readyEl = document.getElementById("ready");
const toTopEl = document.getElementById("toTop");

let rules = {
  wrong: 0,
  bands: [
    { under: 2, points: 10 },
    { under: 4, points: 8 },
    { under: 6, points: 6 },
    { under: 8, points: 4 },
    { under: 9999, points: 2 }
  ]
};
let scores = [];
let q = 0;
let total = 0;
let started = 0;
let tick = 0;
let locked = false;
let aborted = false;
let skipResolve = null;
let happyData = null;
let sadData = null;
let players = [];

const CAT = Math.round(150 * 1.44);

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, "0");

function fmt(iso) {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function points(ok, seconds) {
  if (!ok) return rules.wrong;
  for (const b of rules.bands) {
    if (seconds < b.under) return b.points;
  }
  return rules.bands.at(-1).points;
}

function question() {
  for (;;) {
    const op = Math.random() < 0.5 ? "+" : "-";
    let L = rand(0, 20);
    let R = rand(0, 20);
    if (op === "-") {
      if (L < R) [L, R] = [R, L];
    } else if (L + R > 20) {
      continue;
    }
    const answer = op === "+" ? L + R : L - R;
    const opts = new Set([answer]);
    while (opts.size < 4) {
      const n = answer + rand(-6, 6);
      if (n >= 0 && n <= 20 && n !== answer) opts.add(n);
    }
    return { text: `${L}  ${op}  ${R}`, answer, opts: [...opts].sort(() => Math.random() - 0.5) };
  }
}

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); }
  catch { return []; }
}

function save(list) {
  scores = list;
  localStorage.setItem(KEY, JSON.stringify(list));
}

function syncTopBtn() {
  const show = scores.length > 11 && scoresEl.scrollTop > 20;
  toTopEl.hidden = !show;
  toTopEl.classList.toggle("hidden", !show);
}

function scrollBoard(freshAt) {
  const i = scores.findIndex((s) => s.at === freshAt);
  const row = i >= 0 ? scoresEl.children[i] : null;
  const n = scores.length;
  requestAnimationFrame(() => {
    if (!row || n <= 11) {
      scoresEl.scrollTop = 0;
    } else if (i < 5) {
      scoresEl.scrollTop = 0;
    } else if (i >= n - 5) {
      scoresEl.scrollTop = scoresEl.scrollHeight;
    } else {
      scoresEl.scrollTop = row.offsetTop - (scoresEl.clientHeight / 2) + (row.offsetHeight / 2);
    }
    syncTopBtn();
  });
}

function renderBoard(freshAt) {
  const best = scores.reduce((m, s) => Math.max(m, s.score), 0);
  emptyEl.hidden = scores.length > 0;
  scoresEl.parentElement.hidden = scores.length === 0;
  scoresEl.replaceChildren();
  scores.forEach((s, i) => {
    const li = document.createElement("li");
    const now = s.at === freshAt;
    li.className = "row" + (now ? " fresh" : s.score === best ? " best" : "");
    li.innerHTML = `<span>${i + 1}</span><span>${fmt(s.at)}</span><span class="pts">${s.score}</span>`;
    scoresEl.append(li);
  });
  scrollBoard(freshAt);
}

function setQuit(on) {
  quitEl.hidden = !on;
  quitEl.classList.toggle("hidden", !on);
}

function show(which) {
  const onHome = which === "home";
  home.classList.toggle("hidden", !onHome);
  play.classList.toggle("hidden", onHome);
  home.hidden = !onHome;
  play.hidden = onHome;
  setQuit(!onHome);
}

function paint() {
  const item = question();
  progressEl.textContent = `${q + 1} / ${TOTAL}`;
  sumEl.textContent = item.text;
  choicesEl.replaceChildren();
  item.opts.forEach((n) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = n;
    b.addEventListener("click", () => pick(n === item.answer), { once: true });
    choicesEl.append(b);
  });
  started = performance.now();
  locked = false;
}

function pop(n) {
  countEl.textContent = n;
  countEl.classList.remove("pop");
  void countEl.offsetWidth;
  countEl.classList.add("pop");
}

function stopCats() {
  players.forEach((p) => p.destroy());
  players = [];
}

function fillCats(ok) {
  stopCats();
  catsEl.replaceChildren();
  const data = ok ? happyData : sadData;
  const fig = document.createElement("figure");
  if (data && window.lottie) {
    const box = document.createElement("div");
    box.className = "lottie";
    box.style.width = CAT + "px";
    box.style.height = CAT + "px";
    fig.append(box);
    players.push(lottie.loadAnimation({
      container: box,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: data
    }));
  } else {
    const img = document.createElement("img");
    img.src = ok ? "img/happy.gif" : "img/wrong.gif";
    img.alt = "";
    img.width = CAT;
    img.height = CAT;
    fig.append(img);
  }
  catsEl.append(fig);
}

function hidePause() {
  skipResolve?.();
  stopCats();
  pauseEl.classList.remove("show");
  pauseEl.classList.add("hidden");
  pauseEl.hidden = true;
}

async function pause(ok) {
  const last = q + 1 >= TOTAL;
  fillCats(ok);
  readyEl.hidden = last;
  readyEl.classList.toggle("hidden", last);
  countEl.hidden = last;
  countEl.classList.toggle("hidden", last);
  pauseEl.hidden = false;
  pauseEl.classList.remove("hidden");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => pauseEl.classList.add("show"));
  });
  await new Promise((resolve) => {
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      skipResolve = null;
      resolve();
    };
    skipResolve = end;
    (async () => {
      if (last) {
        await wait(2000);
        if (!aborted && !done) end();
        return;
      }
      for (const n of [3, 2, 1]) {
        if (aborted || done) return;
        pop(n);
        await wait(1000);
      }
      end();
    })();
  });
  if (aborted) return;
  hidePause();
}

async function pick(ok) {
  if (locked || aborted) return;
  locked = true;
  const seconds = (performance.now() - started) / 1000;
  total += points(ok, seconds);
  await pause(ok);
  if (aborted) return;
  q += 1;
  if (q >= TOTAL) finish();
  else paint();
}

function abort() {
  aborted = true;
  locked = true;
  clearInterval(tick);
  hidePause();
  show("home");
}

function finish() {
  clearInterval(tick);
  const run = { score: total, at: new Date().toISOString() };
  const next = [run, ...scores].sort((a, b) => b.score - a.score || a.at.localeCompare(b.at));
  save(next);
  renderBoard(run.at);
  show("home");
}

function start() {
  q = 0;
  total = 0;
  aborted = false;
  show("play");
  paint();
  clearInterval(tick);
  tick = setInterval(() => {
    clockEl.textContent = ((performance.now() - started) / 1000).toFixed(1) + "s";
  }, 50);
}

document.getElementById("start").addEventListener("click", start);
quitEl.addEventListener("click", abort);
nowEl.addEventListener("click", () => skipResolve?.());
toTopEl.addEventListener("click", () => {
  scoresEl.scrollTo({ top: 0, behavior: "smooth" });
});
scoresEl.addEventListener("scroll", syncTopBtn, { passive: true });

(async function init() {
  try {
    const res = await fetch("img/happy.json");
    if (res.ok) happyData = await res.json();
  } catch {}
  try {
    const res = await fetch("img/sad.json");
    if (res.ok) sadData = await res.json();
  } catch {}
  try {
    const res = await fetch("data/scoring.json");
    if (res.ok) rules = await res.json();
  } catch {}
  scores = loadLocal();
  if (!scores.length) {
    try {
      const res = await fetch("data/scores.json");
      if (res.ok) scores = await res.json();
    } catch {}
  }
  renderBoard();
})();

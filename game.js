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
const fixEl = document.getElementById("fix");
const explainEl = document.getElementById("explain");
const speakBtn = document.getElementById("speak");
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
let current = null;
let nextTimer = 0;
let lines = {};
let speakStop = null;
let currentUtterance = null;
let shown = "";
let spoken = "";
let again = false;
let waitingRead = false;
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
    return { L, R, op, text: `${L}  ${op}  ${R}`, answer, opts: [...opts].sort(() => Math.random() - 0.5) };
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

function setOn(el, on) {
  el.hidden = !on;
  el.classList.toggle("hidden", !on);
}

function paint() {
  current = question();
  const item = current;
  progressEl.textContent = `${q + 1} / ${TOTAL}`;
  sumEl.textContent = item.text;
  choicesEl.replaceChildren();
  item.opts.forEach((n) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = n;
    b.addEventListener("click", () => pick(n, n === item.answer), { once: true });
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

function asPair(value) {
  if (!value) return null;
  if (typeof value === "string") return { show: value, say: value };
  return { show: value.show || value.say, say: value.say || value.show };
}

function lookup(L, op, R) {
  const found = asPair(lines[`${L}${op}${R}`]) || (op === "+" ? asPair(lines[`${R}+${L}`]) : null);
  if (found) return found;
  if (op === "+" && (L === 0 || R === 0)) {
    const n = L + R;
    const line = `Adding 0 keeps the number: ${n}.`;
    return { show: line, say: line };
  }
  if (op === "-" && R === 0) {
    const line = `Taking away 0 leaves ${L}.`;
    return { show: line, say: line };
  }
  const answer = op === "+" ? L + R : L - R;
  return {
    show: `${L} ${op} ${R} = ${answer}.`,
    say: `${L} ${op === "+" ? "plus" : "minus"} ${R} is equal to ${answer}.`
  };
}

function stopSpeak() {
  speakStop?.();
  if (window.speechSynthesis) speechSynthesis.cancel();
}

function loadVoices() {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) {
      resolve([]);
      return;
    }
    let settled = false;
    const finish = () => {
      const list = speechSynthesis.getVoices();
      if (!list.length) return false;
      if (settled) return true;
      settled = true;
      speechSynthesis.removeEventListener("voiceschanged", onChange);
      resolve(list);
      return true;
    };
    const onChange = () => finish();
    if (finish()) return;
    speechSynthesis.addEventListener("voiceschanged", onChange);
    speechSynthesis.getVoices();
    setTimeout(() => {
      if (settled) return;
      settled = true;
      speechSynthesis.removeEventListener("voiceschanged", onChange);
      resolve(speechSynthesis.getVoices());
    }, 700);
  });
}

function englishVoice(voices) {
  const list = voices || [];
  const en = list.filter((v) => /^en([-_]|$)/i.test(v.lang) || /zira|david|aria|jenny|samantha/i.test(v.name));
  return en.find((v) => /zira/i.test(v.name))
    || en.find((v) => /en-US/i.test(v.lang))
    || en[0]
    || null;
}

function say(showText, speechText) {
  const spokenText = speechText || showText;
  explainEl.replaceChildren();
  const words = showText.split(/\s+/).filter(Boolean);
  const speechWords = spokenText.split(/\s+/).filter(Boolean);
  const ranges = [];
  let at = 0;
  speechWords.forEach((word, i) => {
    const start = spokenText.indexOf(word, at);
    ranges.push({ i, start });
    at = start + word.length;
  });
  words.forEach((word, i) => {
    const span = document.createElement("span");
    span.className = "word";
    span.textContent = word;
    explainEl.append(span);
    if (i < words.length - 1) explainEl.append(" ");
  });
  setOn(explainEl, true);
  const nodes = [...explainEl.querySelectorAll(".word")];
  const mark = (i) => nodes.forEach((n, j) => n.classList.toggle("on", j === i));
  const markSpeech = (speechIndex) => {
    if (!nodes.length) return;
    const last = Math.max(1, speechWords.length - 1);
    mark(Math.round((speechIndex / last) * (nodes.length - 1)));
  };

  return new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    let pulse = 0;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(pulse);
      speakStop = null;
      resolve();
    };
    speakStop = () => {
      if (window.speechSynthesis) speechSynthesis.cancel();
      done();
    };
    if (!window.speechSynthesis) {
      done();
      return;
    }
    loadVoices().then((voices) => {
      if (settled) return;
      const picked = englishVoice(voices);
      const voice = new SpeechSynthesisUtterance(spokenText);
      voice.lang = "en-US";
      voice.rate = 0.62;
      if (picked) voice.voice = picked;
      currentUtterance = voice;
      let heard = false;
      voice.onboundary = (event) => {
        if (event.name && event.name !== "word") return;
        heard = true;
        let hit = 0;
        ranges.forEach((r) => {
          if (event.charIndex >= r.start) hit = r.i;
        });
        markSpeech(hit);
      };
      voice.onend = done;
      voice.onerror = (event) => {
        if (event.error === "canceled" || event.error === "interrupted") return;
        done();
      };
      const ms = Math.max(2800, speechWords.length * 720);
      const startedAt = performance.now();
      pulse = setInterval(() => {
        if (settled || heard) return;
        const step = Math.min(speechWords.length - 1, Math.floor(((performance.now() - startedAt) / ms) * speechWords.length));
        markSpeech(step);
      }, 80);
      timer = setTimeout(done, ms + 5000);
      speechSynthesis.cancel();
      setTimeout(() => {
        if (!settled) speechSynthesis.speak(voice);
      }, 150);
    });
  });
}

function hidePause() {
  clearTimeout(nextTimer);
  stopSpeak();
  skipResolve?.();
  stopCats();
  setOn(fixEl, false);
  setOn(explainEl, false);
  setOn(speakBtn, false);
  shown = "";
  spoken = "";
  explainEl.replaceChildren();
  pauseEl.classList.remove("show");
  pauseEl.classList.add("hidden");
  pauseEl.hidden = true;
}

async function pause(ok, picked) {
  const last = q + 1 >= TOTAL;
  fillCats(ok);
  clearTimeout(nextTimer);
  if (!ok) {
    setOn(readyEl, false);
    setOn(countEl, false);
    fixEl.innerHTML = `${current.L}${current.op}${current.R} = <span class="bad">${picked}</span> ${current.answer}`;
    setOn(fixEl, true);
    nowEl.textContent = "NEXT";
    setOn(nowEl, false);
  } else {
    setOn(fixEl, false);
    setOn(explainEl, false);
    setOn(speakBtn, false);
    nowEl.textContent = "NOW!";
    setOn(readyEl, !last);
    setOn(countEl, !last);
    setOn(nowEl, !last);
  }
  pauseEl.hidden = false;
  pauseEl.classList.remove("hidden");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => pauseEl.classList.add("show"));
  });
  if (!ok) {
    const line = lookup(current.L, current.op, current.R);
    shown = line.show;
    spoken = line.say;
    setOn(speakBtn, true);
    waitingRead = true;
    do {
      again = false;
      await say(shown, spoken);
      if (aborted) return;
    } while (again);
    waitingRead = false;
    setOn(nowEl, true);
  }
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
      if (!ok) return;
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

async function pick(picked, ok) {
  if (locked || aborted) return;
  locked = true;
  const seconds = (performance.now() - started) / 1000;
  total += points(ok, seconds);
  await pause(ok, picked);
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
  loadVoices();
  paint();
  clearInterval(tick);
  tick = setInterval(() => {
    clockEl.textContent = ((performance.now() - started) / 1000).toFixed(1) + "s";
  }, 50);
}

document.getElementById("start").addEventListener("click", start);
quitEl.addEventListener("click", abort);
nowEl.addEventListener("click", () => skipResolve?.());
speakBtn.addEventListener("click", () => {
  if (!spoken) return;
  if (waitingRead) {
    again = true;
    stopSpeak();
    return;
  }
  say(shown, spoken);
});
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
    const res = await fetch("data/explanations.json");
    if (res.ok) lines = await res.json();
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

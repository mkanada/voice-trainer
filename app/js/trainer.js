// Telas "Aprender a afinar": lista de lições e a lição com a bolinha que segue a voz.
import { Session } from './audio.js';
import { GROUPS, LESSONS, NoteFinder, TargetHold } from './lesson.js';

const $ = (id) => document.getElementById(id);
const HELP_AFTER = 9; // segundos tentando antes de o app mostrar o caminho sozinho

export function createTrainer({ prefs, save, explain, feedback, goHome }) {
  const canvas = $('ball');
  const g = canvas.getContext('2d');
  const say = (...a) => feedback($('t-feedback'), ...a);
  let run = null;

  // ---------- lista ----------
  function showList() {
    stop();
    $('lesson').hidden = true;
    $('home').hidden = true;
    $('lessons').hidden = false;
    const next = LESSONS.find((l) => !prefs.lessons.includes(l.id));
    const button = (l) => {
      const b = document.createElement('button');
      b.dataset.lesson = l.id;
      b.classList.toggle('last', l === next);
      const text = document.createElement('span');
      text.append(`${LESSONS.indexOf(l) + 1}. ${l.title}`, Object.assign(document.createElement('small'), { textContent: l.about }));
      b.append(text);
      if (prefs.lessons.includes(l.id)) b.append(Object.assign(document.createElement('span'), { className: 's-ok', textContent: '✓ Feita' }));
      b.onclick = () => start(l);
      return b;
    };
    $('lesson-list').replaceChildren(...GROUPS.flatMap((group) => [
      Object.assign(document.createElement('h2'), { textContent: group.title }), ...group.lessons.map(button),
    ]));
    // A lista é comprida: já abre na próxima lição a fazer.
    if (next && next !== LESSONS[0]) $('lesson-list').querySelector('.last').scrollIntoView({ block: 'center' });
    else $('lessons').scrollTop = 0;
  }

  // ---------- lição ----------
  async function start(lesson) {
    if (run) return;
    const steps = lesson.steps();
    // Sem a nota da pessoa não há de onde partir: acha primeiro.
    if (prefs.base === null && !steps[0].find) steps.unshift({ find: true });
    const me = { lesson, steps, index: -1, session: new Session(), trail: [], play: null, listenFrom: Infinity, phase: 'open' };
    run = me;
    $('lessons').hidden = true;
    $('lesson').hidden = false;
    $('t-title').textContent = lesson.title;
    $('t-controls').hidden = false;
    $('t-done').hidden = true;
    $('t-count').textContent = '';
    say('count', '', 'Preparando o microfone…');
    try {
      await me.session.open({ mic: true, onPitch: (p) => hear(me, p) });
    } catch (e) {
      if (run !== me) return;
      showList();
      explain(e);
      return;
    }
    if (run !== me) return;
    try { me.lock = await navigator.wakeLock?.request('screen'); } catch { /* sem problema */ }
    if (run !== me) { me.lock?.release(); return; }
    nextStep(me);
    requestAnimationFrame(() => tick(me));
  }
  function stop() {
    if (!run) return;
    run.session.close();
    run.lock?.release().catch(() => {});
    run = null;
  }
  const now = (r) => r.session.ctx.currentTime;

  /** Toca um caminho de notas [[midi, segundos, desliza?]] e só volta a escutar depois que o som acabar. */
  function playPath(r, path, wait = 0) {
    r.session.warm(path.map(([midi, dur]) => [midi, dur]));
    const start = now(r) + 0.15;
    const end = r.session.path(path, start);
    r.play = { path, start: start + r.session.outputDelay, end: end + r.session.outputDelay };
    r.listenFrom = r.play.end + 0.3 + wait;
    r.trail = [];
  }
  function nextStep(r) {
    r.index++;
    if (r.index >= r.steps.length) { finish(r); return; }
    const step = r.steps[r.index];
    r.step = step;
    r.part = 0;
    r.hold = null;
    r.phase = 'sing';
    r.help = null;
    $('t-count').textContent = `${r.index + 1} de ${r.steps.length}`;
    $('t-hear').hidden = !!step.find;
    $('t-skip').hidden = !!step.find;
    if (step.find) {
      r.finder = new NoteFinder();
      r.listenFrom = now(r) + 0.2;
      return;
    }
    aim(r);
    if (step.play) playPath(r, step.targets.map((t) => [prefs.base + t, step.targets.length > 1 ? 0.6 : 1.3]), step.wait);
    else r.listenFrom = now(r) + 0.1;
  }
  function aim(r) {
    r.hold = new TargetHold(prefs.base + r.step.targets[r.part], r.step);
    r.trying = 0;
  }
  /** Mostra o caminho: da nota que a pessoa está cantando até o alvo. Sem voz, só toca o alvo. */
  function showWay(r) {
    if (!r.hold || r.phase !== 'sing') return;
    const { sung, target, diff, state } = r.hold;
    r.trying = 0;
    if (sung !== null && state !== 'ok') {
      r.help = diff < 0 ? 'A voz sobe assim ↑' : 'A voz desce assim ↓';
      playPath(r, [[sung, 0.6], [target, 0.9, true], [target, 0.9]]);
    } else {
      r.help = null;
      playPath(r, [[target, 1.3]]);
    }
  }

  function hear(r, p) {
    if (run !== r || r.phase !== 'sing' || p.time < r.listenFrom) return;
    if (r.play) { r.play = null; r.help = null; }
    if (r.step.find) {
      const f = r.finder.update(p.midi, p.time);
      r.found = f;
      r.trail.push({ time: p.time, midi: p.midi === null ? null : f.midi });
      if (f.found !== null) {
        prefs.base = f.found;
        save();
        succeed(r);
      }
      return;
    }
    const h = r.hold.update(p.midi, p.time);
    r.trail.push({ time: p.time, midi: p.midi === null ? null : h.sung });
    if (r.trail.length > 400) r.trail.shift();
    if (h.done) {
      if (r.part + 1 < r.step.targets.length) { r.part++; aim(r); } else succeed(r);
    } else if (h.state === 'baixo' || h.state === 'alto') {
      r.trying += 1024 / r.session.ctx.sampleRate;
      if (r.trying > HELP_AFTER) showWay(r);
    }
  }
  function succeed(r) {
    r.phase = 'won';
    r.wonUntil = now(r) + 1.3;
    r.session.chime(now(r) + 0.05);
  }
  function finish(r) {
    if (!prefs.lessons.includes(r.lesson.id)) prefs.lessons.push(r.lesson.id);
    save();
    stop();
    say('ok', 'Você conseguiu!', r.skipped ? 'Repita quando quiser para fazer sem pular.' : 'Quanto mais repetir, mais fácil fica.');
    $('t-count').textContent = '';
    $('t-controls').hidden = true;
    $('t-done').hidden = false;
    const next = LESSONS[LESSONS.indexOf(r.lesson) + 1];
    $('t-next').textContent = next ? `Próxima: ${next.title}` : 'Ir para a música';
    $('t-next').onclick = () => {
      if (next) start(next);
      else { $('lesson').hidden = true; goHome(); }
    };
    $('t-again').onclick = () => start(r.lesson);
  }

  // ---------- desenho ----------
  function ghost(r) {
    if (!r.play) return null;
    let t = now(r) - r.play.start;
    if (t < 0) return null;
    let prev = r.play.path[0][0];
    for (const [midi, dur, slide] of r.play.path) {
      if (t <= dur) return slide ? prev + ((midi - prev) * t) / dur : midi;
      t -= dur;
      prev = midi;
    }
    return null;
  }
  function tick(r) {
    if (run !== r) return;
    if (r.phase === 'won' && now(r) >= r.wonUntil) nextStep(r);
    if (run !== r) return;
    const h = r.hold;
    if (r.phase === 'won') say('ok', 'Isso!', r.step.find ? 'Achei a sua nota' : '');
    else if (r.play && r.listenFrom - r.play.end > 1 && now(r) > r.play.end) say('count', 'Guarde a nota…', 'Ainda não cante');
    else if (r.play) say('count', 'Escute…', r.help || '');
    else if (r.step.find) say('count', 'Cante “aaa”', r.found?.midi ? 'Isso, segure sem mudar…' : 'Sem força, na altura em que você fala');
    else if (h.state === 'ok') say('ok', 'Isso! Segure…');
    else if (h.state === 'baixo') say('baixo', 'Suba ↑', h.diff < -2 ? 'bastante' : 'um pouco');
    else if (h.state === 'alto') say('alto', 'Desça ↓', h.diff > 2 ? 'bastante' : 'um pouco');
    else say('count', 'Cante “aaa”', r.step.say);
    draw(r);
    requestAnimationFrame(() => tick(r));
  }
  function draw(r) {
    const dpr = Math.min(3, devicePixelRatio || 1);
    const w = canvas.clientWidth, height = canvas.clientHeight;
    if (!w || !height) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(height * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#191324';
    g.fillRect(0, 0, w, height);
    const center = (r.step.find ? r.found?.midi ?? prefs.base ?? 55 : prefs.base) + (r.step.find ? 0 : 1);
    const half = 8;
    const unit = (height - 48) / (2 * half);
    const y = (m) => Math.max(20, Math.min(height - 20, height / 2 - (m - center) * unit));
    const cx = w * 0.6;

    if (!r.step.find) {
      const current = r.step.targets[r.part];
      const bh = Math.max(26, r.step.tol * 2 * unit);
      const bar = (t, color, width) => {
        g.fillStyle = color;
        g.beginPath();
        g.rect(0, y(prefs.base + t) - bh / 2, width, bh);
        g.fill();
      };
      const won = r.phase === 'won';
      const hidden = r.step.hidden && !won;
      if (!hidden) {
        for (const t of new Set(r.step.targets)) if (t !== current) bar(t, '#2f2640', w);
        bar(current, won ? '#7be0a0' : '#6b5c86', w);
      }
      // Escondida, a faixa só aparece enquanto a pessoa está acertando.
      if (!won && (!hidden || r.hold.state === 'ok')) bar(current, '#4fae78', w * r.hold.progress);
      if (r.step.targets.length > 1) {
        // Marca a ordem dos degraus: cheios já feitos, vazios por fazer.
        const gap = Math.min(28, (w - 32) / r.step.targets.length);
        r.step.targets.forEach((t, i) => {
          g.fillStyle = i < r.part || won ? '#7be0a0' : i === r.part ? '#f6efe3' : '#4b3f61';
          g.beginPath();
          g.arc(24 + i * gap, height - 24 - (hidden ? 0 : t - Math.min(...r.step.targets)) * 5, 7, 0, 7);
          g.fill();
        });
      }
    }

    const t1 = now(r);
    const px = (time) => cx - (t1 - time) * (w / 6);
    g.strokeStyle = '#f6efe3';
    g.lineWidth = 5;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    let pen = false, tip = null;
    for (const f of r.trail) {
      if (f.midi === null || px(f.time) < -10) { pen = false; continue; }
      if (pen) g.lineTo(px(f.time), y(f.midi)); else g.moveTo(px(f.time), y(f.midi));
      pen = true;
      tip = f;
    }
    g.stroke();
    if (tip && pen) {
      const state = r.phase === 'won' ? 'ok' : r.step.find ? null : r.hold.state;
      g.fillStyle = { ok: '#7be0a0', baixo: '#ffb454', alto: '#6fc3ff' }[state] || '#f6efe3';
      g.strokeStyle = '#211a2e';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(px(tip.time), y(tip.midi), 18, 0, 7);
      g.fill();
      g.stroke();
    }
    const m = r.step.hidden && !r.help ? null : ghost(r); // a bolinha do app entregaria a nota escondida
    if (m !== null) {
      g.strokeStyle = '#f6efe3';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(cx, y(m), 18, 0, 7);
      g.stroke();
    }
  }

  $('t-back').onclick = showList;
  $('l-back').onclick = () => { $('lessons').hidden = true; goHome(); };
  $('t-hear').onclick = () => run && showWay(run);
  $('t-skip').onclick = () => { if (run?.phase === 'sing') { run.skipped = true; nextStep(run); } };
  return {
    showList,
    /** Ao sair do app no meio da lição, volta para a lista. */
    interrupt() { if (run) showList(); },
    get run() { return run; },
  };
}

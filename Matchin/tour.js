(() => {
  'use strict';
  const config = globalThis.matchinTour;
  const seen = 'matchin.tour.v1';
  if (window.frameElement?.hasAttribute('data-tour')) {
    document.documentElement.classList.add('tour-stage');
    return;
  }
  // file: frames have opaque origins. Capture the packed document before UI creation.
  let packed;
  globalThis.prepareTour = () => {
    if (!document.querySelector('#task-catalog[data-src]')) packed = '<!doctype html>' + document.documentElement.outerHTML;
  };
  globalThis.installMatchinTour = (pause, resume) => {
    const launch = document.createElement('button');
    launch.id = 'tour-launch';
    launch.textContent = 'i';
    launch.title = 'Обзор Matchin';
    launch.setAttribute('aria-label', launch.title);
    launch.onpointerdown = e => e.preventDefault();
    launch.onclick = () => openTour(pause, resume);
    document.body.append(launch);
    try { if (localStorage.getItem(seen)) return; } catch {}
    launch.click();
  };

  function openTour(pause, resume) {
    if (document.querySelector('#tour')) return;
    pause();
    const modal = document.createElement('dialog');
    modal.id = 'tour';
    modal.innerHTML = `
      <iframe data-tour tabindex="-1" title="Пример в Matchin"></iframe>
      <button class="leave" aria-label="Выйти из обзора">×</button>
      <header><small></small><h2></h2><progress></progress></header>
      <footer><div class="keys"></div><p aria-live="polite">Загрузка справочников…</p>
      <button class="next" disabled>Продолжить</button></footer>`;
    const get = selector => modal.querySelector(selector);
    const frame = get('iframe'), next = get('.next'), keys = get('.keys'), note = get('p');
    const episodes = config.chapters.flatMap(([title,...rows], chapter) =>
      rows.map(([caption,...steps], index) => ({title,chapter,index,count:rows.length,caption,steps})));
    let position = 0, field, app, startY;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function until(test) {
      const deadline = Date.now()+30000;
      while (modal.open && !test()) {
        if (Date.now()>deadline) throw Error('Нет ответа от Matchin');
        await sleep(60);
      }
    }
    function close() {
      if (!modal.open) return;
      try { localStorage.setItem(seen,'1'); } catch {}
      modal.close();
      modal.remove();
      resume();
    }
    function keyboard(e) {
      if (!e.isTrusted || e.key==='Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key==='Escape') close();
      if (!e.repeat && ['Enter',' ','ArrowDown'].includes(e.key)) next.click();
    }
    get('.leave').onclick = close;
    modal.oncancel = e => { e.preventDefault(); close(); };
    modal.onkeydown = e => {
      if (e.target===get('.leave') && ['Enter',' '].includes(e.key)) return;
      keyboard(e);
    };
    modal.onwheel = e => { if (e.deltaY>12) next.click(); };
    modal.ontouchstart = e => { startY=e.touches[0].clientY; };
    modal.ontouchend = e => { if (startY-e.changedTouches[0].clientY>55) next.click(); };
    next.onclick = () => {
      if (++position===episodes.length) close();
      else play().catch(fail);
    };
    function fail(error) {
      if (!modal.open) return;
      note.textContent = error.message;
      next.textContent = 'Повторить';
      next.disabled = false;
      next.onclick = () => { modal.close(); modal.remove(); resume(); openTour(pause,resume); };
    }
    function animate(node, frames) {
      if (!reduced && node) node.animate(frames,{duration:config.motion,easing:'ease-out'});
    }
    function show(label, rejected=false) {
      const badge = document.createElement('kbd');
      badge.textContent = label;
      badge.classList.toggle('refused',rejected);
      keys.append(badge);
      while (keys.children.length>8) keys.firstChild.remove();
      animate(badge,[{transform:'translateY(6px)',opacity:0},{}]);
    }
    const arrows = {'↑':'ArrowUp','↓':'ArrowDown','←':'ArrowLeft','→':'ArrowRight'};
    async function step(action) {
      const target = field.operationPanel?.hidden===false ? field.operationSurface : field;
      const input = target.input, win = frame.contentWindow;
      const key = action.key || arrows[action] || (action.all?'a':null);
      if (action.clear) {
        await step({all:true});
        if (modal.open) await step({key:'Backspace'});
        return;
      }
      if (action.wait) return sleep(action.wait);
      if (action.pulse) {
        animate(field.formula.querySelector(action.pulse)||field.formula,[{color:'#f9c578'},{}]);
      } else if (action.history || action.verify) {
        show(action.history?'История':'Проверка');
        if (action.history) {
          await until(()=>!field.proofPending);
          if (!modal.open) return;
          field.root.querySelector('.history-start').click();
        }
        await until(()=>!field.proofPending);
        if (!modal.open) return;
        const session = field.transformationHistory;
        if (!session || action.verify && (!session.lastResult?.accepted || !session.recordRevision))
          throw Error(session?.lastResult?.reason || 'Проверка не подтверждена');
        show(action.history?'Старт':'✓ Принято');
        await sleep(config.beat*2);
      } else if (action.click) {
        const button = field.root.querySelector(action.click);
        if (!button || button.disabled) throw Error('Недоступно действие «'+action.label+'»');
        show(action.label);
        button.click();
      } else {
        const char = action.reject || action;
        if (key) input.dispatchEvent(new win.KeyboardEvent('keydown',{
          key,ctrlKey:!!action.all,bubbles:true,cancelable:true
        }));
        if (!key || key==='Backspace') input.dispatchEvent(new win.InputEvent('beforeinput',{
          inputType:key?'deleteContentBackward':'insertText',data:key?null:char,bubbles:true,cancelable:true
        }));
        const rejected = !!target.editor.view().rejection;
        const label = action.all?'Ctrl + A':action.key || (char===' '?'Пробел':char);
        show(label+(rejected?' ×':''),rejected);
        if (rejected!==!!action.reject) throw Error('Неожиданный результат ввода «'+label+'»');
        animate(target.caret,[{boxShadow:'0 0 0 8px #dbb87455'},{}]);
      }
      await sleep(config.beat);
    }
    async function play() {
      next.disabled = true;
      const item = episodes[position];
      if (!item.index || field.transformationHistory) {
        field.destroy();
        field = app.createField(0,120,true);
      }
      field.operationInput.inputMode=field.input.inputMode='none';
      field.focus();
      keys.replaceChildren();
      get('small').textContent = 'Глава '+(item.chapter+1)+' / '+config.chapters.length+'　·　'+(item.index+1)+' из '+item.count;
      get('h2').textContent = item.title;
      get('progress').max = episodes.length;
      get('progress').value = position+1;
      note.textContent = item.caption;
      for (const command of item.steps) {
        for (const action of typeof command==='string' ? command : [command]) {
          if (!modal.open) return;
          await step(action);
        }
      }
      next.textContent = position===episodes.length-1?'Завершить':'Продолжить ↓';
      next.disabled = false;
    }
    async function init() {
      if (packed) frame.srcdoc=packed;
      else frame.src=location.href;
      document.body.append(modal);
      modal.showModal();
      await until(()=>frame.contentWindow?.Matchin?.physics.store.catalogue);
      if (!modal.open) return;
      app = frame.contentWindow.Matchin;
      field = app.fields[0];
      frame.contentDocument.addEventListener('keydown',keyboard,true);
      frame.contentDocument.documentElement.style.setProperty('--tour-scale',config.scale);
      await play();
    }
    init().catch(fail);
  }
})();

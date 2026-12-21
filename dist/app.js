import {blankDeck,ready,sideReady,newGame,unplayed,selectQuestion,award,undoAward,remaining,validateDeck,mediaType,MAX_FILE,COUNT,BLITZ_SECONDS,sectorLabels,isBlitz,blankPair,pairs,allSides,pauseDiscussion,judgeBlitz} from './state.mjs?v=9';
import {get,put,write,database} from './db.mjs';
const app=document.querySelector('#app'), dialog=document.querySelector('#dialog');
const minuteTrack = document.querySelector('#minute-track');
const blitzTrack = document.querySelector('#blitz-track');
const spinTrack = document.querySelector('#spin-track');
const questionTrack = document.querySelector('#question-track');
const incorrectTrack = document.querySelector('#incorrect-track');
const correctTracks = [document.querySelector('#correct-track-1'), document.querySelector('#correct-track-2')];
let activeTrack;
const discussionTrack = () => game.blitz ? blitzTrack : minuteTrack;
const mediaSelector = 'audio:not([data-soundtrack]),video';
const SPIN_DURATION = 10_000;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2 30 16 16 30 2 16Z M16 8 24 16 16 24 8 16Z"/><circle cx="16" cy="16" r="2"/></svg>';
let deck=blankDeck(), game=null, screen='home', selected=0, selectedPair=0, revealed=false, spinning=false, uploadBusy=false, saveTimer, saveQueue=Promise.resolve(), saveError=false, renderId=0, toastTimer;
let urls=[], dirty=false, revision=0;
const readyCount=()=>deck.questions.filter(ready).length;
const editorPair = (data = deck) => pairs(data.questions[selected])[selectedPair];
const sectorName = q => sectorLabels[q.type] ?? sectorLabels.regular;
const mediaIds = ({questions}) => new Set(questions.flatMap(q => allSides(q).flatMap(side => side.media.map(m => m.id))));
const currentSector = () => game.deck.questions[game.current - 1];
const gameInProgress = () => game?.active && (game.history.length < COUNT || game.phase === 'blitz-result');
const labelSide=side=>side==='question'?'Вопрос':'Правильный ответ';
function toast(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),5000);}
function error(err){console.error(err);toast(err.name==='QuotaExceededError'?'Недостаточно места в браузере. Сохраните резервную копию и освободите место.':err.message||'Не удалось выполнить действие.');}
function saveStatus(text){const el=document.querySelector('#save-status');if(el)el.textContent=text;}
function queueSave(){dirty=true;revision++;clearTimeout(saveTimer);saveStatus('Сохраняем…');saveTimer=setTimeout(()=>saveDeck().catch(error),350);}
function saveDeck(){clearTimeout(saveTimer);const snapshot=structuredClone(deck), savedRevision=revision;saveQueue=saveQueue.catch(()=>{}).then(()=>put('settings','deck',snapshot)).then(()=>{saveError=false;if(savedRevision===revision)dirty=false;saveStatus(dirty?'Сохраняем…':'Сохранено на этом ноутбуке');}).catch(e=>{saveError=true;saveStatus('Не сохранено — попробуйте снова');throw e;});return saveQueue;}
async function saveGame(){await put('settings','game',game);}
function stopMedia(){document.querySelectorAll(mediaSelector).forEach(m=>m.pause());}
function clean(){stopMedia();urls.forEach(u=>URL.revokeObjectURL(u));urls=[];renderId++;}
function brand(){return `<div class="brand">${icon}<span>ИГРОВОЙ СТОЛ<small>КЛУБ ИНТЕЛЛЕКТУАЛЬНОЙ ИГРЫ</small></span></div>`;}
function header(tail=''){return `<header>${brand()}<div class="header-actions">${tail}</div></header>`;}
function button(action,text,cls='',disabled=false){return `<button data-action="${action}" class="${cls}" ${disabled?'disabled':''}>${text}</button>`;}
function fullscreenButton(){return button('fullscreen',document.fullscreenElement?'Оконный режим':'На весь экран','ghost');}
function wheel(interactive=false){
  const done=new Set(game?.history.map(x=>x.number)||[]);
  return `<div class="wheel-wrap"><div class="wheel" aria-label="Игровой стол с 13 секторами"><div class="wheel-rings"></div>${Array.from({length:13},(_,i)=>{
    const a=(i*360/13-90)*Math.PI/180,x=50+37*Math.cos(a),y=50+37*Math.sin(a),played=interactive&&done.has(i+1);
    return interactive?`<button class="envelope ${played?'played':''}" style="left:${x}%;top:${y}%" data-action="select" data-number="${i+1}" aria-label="Вопрос ${i+1}${played?', сыгран':''}" ${played||spinning?'disabled':''}><span>${String(i+1).padStart(2,'0')}</span>${played?'<small>сыгран</small>':''}</button>`:`<span class="envelope decorative" style="left:${x}%;top:${y}%">${String(i+1).padStart(2,'0')}</span>`;
  }).join('')}<div class="spinner ${spinning?'spinning':''}" aria-hidden="true"><div class="needle"></div><div class="spindle"></div></div></div></div>`;
}
function render(){clean();document.body.dataset.screen=screen;if(screen==='editor')editor();else if(screen==='game')playScreen();else home();}
function home(){
  app.innerHTML=header('<span class="edition">13 секторов · один игровой вечер</span>')+`<section class="home-grid"><div class="home-intro"><p class="eyebrow">Новогодний вечер за столом</p><h1>Что? Где?<br><em>Когда?</em></h1><p class="intro">Соберите друзей. Откройте вопрос.<br>Пусть у каждой минуты будет своя интрига.</p>${wheel()}<p class="wheel-caption">Тринадцать секторов. Тринадцать историй.</p></div><div class="home-panel"><p class="eyebrow">Ваш игровой комплект</p><h2>${esc(deck.title||'Вечер с друзьями')}</h2><div class="readiness"><strong>${readyCount()}<span> / 13</span></strong><p>секторов готовы<br>к игре</p></div><div class="progress"><i style="width:${readyCount()/13*100}%"></i></div><div class="home-controls">${button('editor','Подготовить вопросы','primary')}${gameInProgress()?button('resume','Продолжить игру','secondary'):''}${button('new-game',game?'Начать новую игру':'Начать игру','secondary',readyCount()!==13)}</div><p class="hint">${readyCount()===13?'Комплект готов. Ответы откроются только по вашей кнопке.':'Заполните вопросы и ответы в каждой из 13 карточек. Можно использовать текст, картинки, видео и аудио.'}</p><div class="home-note"><span class="note-icon">◈</span><p><b>Один экран для всех</b><br>Во время игры — только стол, вопрос и управление. Редактор остаётся за кулисами.</p></div><p class="storage-note">Вопросы и файлы сохраняются в этом браузере. Резервную копию можно скачать в редакторе.</p></div></section>`;
}
function editor(){
  const q=deck.questions[selected];
  app.innerHTML=header(button('home','К началу','ghost')+button('launch-editor','Начать игру','primary',readyCount()!==13))+`<div class="editor-heading"><div><p class="eyebrow">Подготовка вечера</p><h1>Ваши 13 секторов</h1></div><div class="save-info"><span id="save-status">${saveError?'Не сохранено — попробуйте снова':dirty?'Сохраняем…':'Сохранено на этом ноутбуке'}</span>${button('save','Сохранить','text-button')}</div></div><div class="editor-layout"><aside class="deck-sidebar"><label for="deck-title">Название комплекта</label><input id="deck-title" maxlength="120" value="${esc(deck.title)}"><div class="sidebar-title"><b>Карточки</b><span id="ready-count">${readyCount()} / 13 готовы</span></div><nav class="question-grid" aria-label="Выбор карточки">${deck.questions.map((q,i)=>`<button data-action="edit-question" data-index="${i}" class="question-tab ${selected===i?'selected':''} ${ready(q)?'ready':''}" aria-label="Сектор ${i+1}, ${sectorName(q)}, ${ready(q)?'готов':'не заполнен'}" ${selected===i?'aria-current="true"':''}><span>${String(i+1).padStart(2,'0')}</span><small>${isBlitz(q)?sectorName(q):ready(q)?'Готов':'Черновик'}</small></button>`).join('')}</nav><p class="hint">Обычный сектор содержит один вопрос с ответом. Для блица и суперблица заполните три пары.</p><div class="backup-tools">${button('export','Скачать комплект','secondary')}${button('import','Загрузить комплект','ghost')}<input id="import-file" type="file" accept=".json,application/json" hidden><p class="storage-note">Резервная копия включает все медиа. Скачайте её перед очисткой браузера или переносом на другой компьютер.</p></div></aside><section class="question-editor"><div class="card-heading"><h2>Сектор <span>${String(selected+1).padStart(2,'0')}</span></h2><span class="tag" id="card-status">${ready(q)?'Готов к игре':'Черновик'}</span></div><label class="question-name">Название вопроса<input id="question-title" maxlength="160" placeholder="Например, Новосибирск" value="${esc(q.title||'')}"></label>${sectorTypeEditor(q)}<div class="sides">${editSide(editorPair(),'question')}${editSide(editorPair(),'answer')}</div><div class="editor-footer">${button('previous','Предыдущий','ghost',selected===0)}<span>${selected+1} из 13</span>${button('next','Следующий','secondary',selected===12)}</div></section></div>`;
  hydrate(app);
}
function sectorTypeEditor(q) {
  return `<div class="sector-options">
    <div class="question-name"><label for="sector-type">Тип сектора</label>
      <select id="sector-type" ${uploadBusy?'disabled':''}>${Object.entries(sectorLabels).map(([type,label]) =>
        `<option value="${type}" ${(q.type ?? 'regular') === type ? 'selected' : ''}>${label}</option>`).join('')}</select>
    </div>
    ${isBlitz(q) ? `<nav class="pair-tabs" aria-label="Вопросы сектора">${pairs(q).map((_,index) =>
      `<button class="${index === selectedPair ? 'secondary selected' : 'ghost'}" data-action="edit-pair" data-index="${index}" aria-pressed="${index === selectedPair}">Вопрос ${index + 1}</button>`).join('')}</nav>` : ''}
  </div>`;
}
function editSide(q,side){
  const content=q[side];
  return `<section class="side-card ${side}"><div class="side-heading"><span class="eyebrow">${side==='question'?'Игроки увидят сначала':'Только после раскрытия'}</span><h3>${labelSide(side)}</h3></div><label class="sr-only" for="text-${side}">Текст: ${labelSide(side)}</label><textarea id="text-${side}" data-side="${side}" maxlength="20000" placeholder="${side==='question'?'Напишите вопрос или добавьте медиа ниже…':'Напишите ответ, объяснение или добавьте изображение…'}">${esc(content.text)}</textarea><div class="media-list">${content.media.map((m,i)=>`<div class="media-edit">${mediaMarkup(m,true)}<div class="media-file"><span title="${esc(m.name)}">${esc(m.name)}</span><button class="text-button danger" data-action="remove-media" data-side="${side}" data-index="${i}" aria-label="Убрать файл ${esc(m.name)}">Убрать</button></div>${m.type!=='image'?`<div class="clip"><label>Начало, сек.<input type="number" min="0" step="0.1" data-clip="start" data-side="${side}" data-index="${i}" value="${m.start||0}"></label><label>Конец, сек.<input type="number" min="0" step="0.1" data-clip="end" data-side="${side}" data-index="${i}" value="${m.end??''}" placeholder="До конца"></label></div>`:''}</div>`).join('')}</div><label class="dropzone" data-drop="${side}"><span class="upload-icon">＋</span><strong>${uploadBusy?'Загружаем…':'Добавить медиа'}</strong><span>Картинка, видео или аудио · до 100 МБ на файл</span><span>Выберите файлы или перетащите сюда</span><input type="file" data-upload="${side}" accept="image/*,video/*,audio/*" multiple ${uploadBusy?'disabled':''}></label>${button('preview', 'Посмотреть на экране', 'ghost preview-button',!sideReady(content)).replace('data-action="preview"',`data-action="preview" data-side="${side}"`)}</section>`;
}
function updateEditorStatus(){
  if(screen!=='editor')return;
  const count=readyCount();document.querySelector('#ready-count').textContent=`${count} / 13 готовы`;
  document.querySelector('[data-action="launch-editor"]').disabled=count!==13;
  document.querySelector('#card-status').textContent=ready(deck.questions[selected])?'Готов к игре':'Черновик';
  document.querySelectorAll('.question-tab').forEach((b,i)=>{
    const q=deck.questions[i],ok=ready(q);
    b.classList.toggle('ready',ok);
    b.querySelector('small').textContent=isBlitz(q)?sectorName(q):ok?'Готов':'Черновик';
    b.setAttribute('aria-label',`Сектор ${i+1}, ${sectorName(q)}, ${ok?'готов':'не заполнен'}`);
  });
  document.querySelectorAll('[data-action="preview"]').forEach(b=>b.disabled=!sideReady(editorPair()[b.dataset.side]));
}
function mediaMarkup(m,editing=false){
  const attr=`data-asset="${esc(m.id)}" data-kind="${m.type}" data-start="${m.start||0}" data-end="${m.end??''}"`;
  if(m.type==='image')return `<figure class="media-view"><img ${attr} alt="${editing?esc(m.name):'Иллюстрация к '+(revealed?'ответу':'вопросу')}" draggable="false"></figure>`;
  return `<div class="media-view ${m.type}"><${m.type} ${attr} controls preload="metadata" ${m.type==='video'?'playsinline':''} aria-label="${m.type==='video'?'Видеофрагмент':'Аудиофрагмент'}"></${m.type}></div>`;
}
async function hydrate(root){
  const version=renderId;
  for(const el of root.querySelectorAll('[data-asset]')){
    try{
      const file=await get('assets',el.dataset.asset);if(!el.isConnected||version!==renderId)continue;
      if(!file)throw new Error('Медиафайл не найден. Добавьте его заново в редакторе.');
      const url=URL.createObjectURL(file);urls.push(url);el.src=url;
      el.addEventListener('error',()=>{if(el.parentElement&&!el.parentElement.querySelector('.media-error')){const p=document.createElement('p');p.className='media-error';p.textContent='Не удалось воспроизвести файл. Проверьте формат в редакторе.';el.parentElement.append(p);}});
      if(el.dataset.kind!=='image'){
        const start=Number(el.dataset.start),end=el.dataset.end===''?null:Number(el.dataset.end);
        el.addEventListener('loadedmetadata',()=>{if(start>0&&start<el.duration)el.currentTime=start;if(start>=el.duration||end>el.duration){const p=document.createElement('p');p.className='media-error';p.textContent='Границы фрагмента выходят за длительность файла. Исправьте их в редакторе.';el.parentElement.append(p);}});
        el.addEventListener('play',()=>{document.querySelectorAll(mediaSelector).forEach(other=>{if(other!==el)other.pause();});if(el.currentTime<start||(end!==null&&el.currentTime>=end))el.currentTime=start;});
        el.addEventListener('timeupdate',()=>{if(end!==null&&el.currentTime>=end&&!el.paused){el.pause();el.currentTime=end;}});
      }
    }catch(e){if(el.isConnected){const p=document.createElement('p');p.className='media-error';p.textContent=e.message;el.replaceWith(p);}}
  }
}
function scoreMarkup(){return `<div class="scoreboard" aria-label="Счёт игры"><div><span>Знатоки</span><strong>${game.scores[0]}</strong></div><b>:</b><div><span>Зрители</span><strong>${game.scores[1]}</strong></div></div>`;}
function playScreen(){
  const complete=game.history.length===13;
  app.innerHTML=header(`<span class="game-badge">ОБЩИЙ ЭКРАН</span>${fullscreenButton()}${button('pause','Пауза игры','ghost',spinning)}`)+`<div class="game-top"><div><p class="eyebrow">${esc(game.deck.title)}</p><h1>${game.current===null?(complete?'Игра завершена':'За игровым столом'):`Сектор № ${game.current}`}</h1></div>${scoreMarkup()}</div>`;
  if(game.current===null){
    app.insertAdjacentHTML('beforeend',complete?`<section class="finish"><span class="finish-symbol">◈</span><h2>${game.scores[0]>game.scores[1]?'Победа знатоков!':'Победа зрителей!'}</h2><p>Все 13 секторов сыграны. Спасибо за этот вечер.</p>${button('undo','Исправить последний результат','secondary')}${button('finish','Завершить вечер','ghost')}</section>`:`<div class="table-layout">${wheel(true)}<aside class="round-panel"><p class="eyebrow">Следующий раунд</p><h2>${String(game.history.length+1).padStart(2,'0')}<span> / 13</span></h2><p>Волчок выберет один из оставшихся вопросов. Или выберите конверт на столе.</p>${button('spin',spinning?'Волчок вращается…':'Крутить волчок','primary',spinning)}<div class="remaining">Осталось ${unplayed(game).length} из 13 секторов</div>${game.history.length?button('undo','Отменить последнее очко','text-button',spinning):''}<p class="table-note">Ответ откроется только по команде ведущего.</p></aside></div>`);
  }else if(game.phase==='intro'){
    const q=currentSector(),title=q.title?.trim();
    const instructions=q.type==='superblitz'
      ? 'Выберите игрока. Он отвечает на все три вопроса. На каждый — 20 секунд.'
      : 'Отвечает вся команда. На каждый из трёх вопросов — 20 секунд.';
    const special=isBlitz(q);
    app.insertAdjacentHTML('beforeend',`<section class="stage intro-stage">
      ${special && title ? `<p class="eyebrow">${esc(title)}</p>` : ''}
      <h2>${special ? sectorName(q) : esc(title||'Конверт № '+game.current)}</h2>
      ${special ? `<p>${instructions}</p>` : ''}
      ${button('open-question',special?'Начать':'Открыть вопрос','primary')}
    </section>`);
  }else if(isBlitz(currentSector())){
    app.insertAdjacentHTML('beforeend',blitzStage(currentSector()));
    hydrate(app);
  }else{
    const q=currentSector(),side=revealed?q.answer:q.question;
    app.insertAdjacentHTML('beforeend',`<section class="stage ${revealed?'answer-stage':''}"><div class="stage-heading"><p class="eyebrow">${revealed?'Правильный ответ':'Внимание, вопрос'}</p>${revealed?'<span class="answer-mark">Ответ раскрыт</span>':`<div class="timer" id="timer" aria-label="Время обсуждения">${formatTime(remaining(game.timer))}</div>`}</div><div class="question-content">${side.text.trim()?`<div class="stage-text">${esc(side.text)}</div>`:''}<div class="stage-media ${side.media.length>1?'multiple':''}">${side.media.map(m=>mediaMarkup(m)).join('')}</div></div><div class="game-controls">${revealed?`${button('award-a','Очко знатокам','primary')}${button('award-b','Очко зрителям','secondary')}${button('hide-answer','Вернуться к вопросу','ghost')}`:`${button('timer',timerLabel(),'primary')}${button('reset-timer','Сбросить минуту','secondary')}${button('reveal','Показать ответ','reveal')}`}</div><div class="stage-bottom">${button('table','К столу','text-button')}<span>${revealed?'Выберите, кому присудить очко.':'Таймер не раскрывает ответ автоматически.'}</span></div></section>`);
    hydrate(app);
  }
}
function blitzStage(q) {
  const {correct,reason}=game.blitz;
  if(game.phase==='blitz-result'){
    const outcome=reason==='complete'?'Очко знатокам':'Очко зрителям';
    const description=reason==='timeout'?'Время истекло.':reason==='incorrect'?'Ответ не засчитан.':'Засчитаны все три ответа.';
    return `<section class="stage ${revealed?'answer-stage':''}">
      <div class="stage-heading"><p class="eyebrow">${sectorName(q)} · результат</p><span class="answer-mark">Верных ответов: ${correct} из 3</span></div>
      <h2>${outcome}</h2><p>${description}</p>
      ${revealed ? `<div class="blitz-answers">${pairs(q).map(({answer}, index) => `<section>
        <h3>Ответ ${index+1}</h3>${stageContent(answer)}
      </section>`).join('')}</div>` : ''}
      <div class="game-controls">${button(revealed?'hide-answer':'blitz-reveal',revealed?'Скрыть ответы':'Показать ответы','reveal')}${button('table','К столу','secondary')}</div>
    </section>`;
  }
  const pair=pairs(q)[correct];
  const waitingForAnswer=game.timer.seconds===0 && game.timer.deadline===null;
  const controls=revealed
    ? button('blitz-correct','Верно','primary')+button('blitz-incorrect','Неверно','secondary')
    : (waitingForAnswer?'':button('timer',timerLabel(),'primary'))+button('blitz-show-answer','Показать ответ','reveal');
  return `<section class="stage ${revealed?'answer-stage':''}">
    <div class="stage-heading"><p class="eyebrow">${sectorName(q)} · вопрос ${correct+1} из 3</p>
      ${revealed?'<span class="answer-mark">Правильный ответ</span>':`<div class="timer ${waitingForAnswer?'urgent':''}" id="timer" aria-label="Время на обсуждение">${formatTime(remaining(game.timer))}</div>`}
    </div>
    ${stageContent(revealed?pair.answer:pair.question)}
    ${waitingForAnswer&&!revealed?'<p role="status">Время обсуждения вышло. Выслушайте ответ.</p>':''}
    <div class="game-controls">${controls}</div>
  </section>`;
}

function stageContent(side) {
  return `<div class="question-content">
    ${side.text.trim()?`<div class="stage-text">${esc(side.text)}</div>`:''}
    ${side.media.length ? `<div class="stage-media ${side.media.length>1?'multiple':''}">${side.media.map(m=>mediaMarkup(m)).join('')}</div>` : ''}
  </div>`;
}
const formatTime=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
function timerLabel(){
  if(game.timer.deadline)return 'Пауза таймера';
  if(game.blitz)return game.timer.ms===undefined?'Запустить 20 секунд':'Продолжить таймер';
  const seconds=remaining(game.timer);
  return seconds===0?'Начать минуту снова':seconds===60?'Минута обсуждения':'Продолжить обсуждение';
}
function pauseTimer(){
  if(!game?.timer.deadline)return;
  game.timer=pauseDiscussion(game.timer);
  // Let the recorded closing signal finish at the natural deadline.
  if(game.timer.seconds>0)discussionTrack().pause();
}
function toggleTimer(){
  if(game.timer.deadline){pauseTimer();return;}
  const duration=game.blitz?BLITZ_SECONDS:60;
  const seconds=remaining(game.timer)||duration;
  const ms=game.timer.ms??seconds*1000;
  game.timer={seconds,deadline:Date.now()+ms};
  playTrack(discussionTrack(),duration-ms/1000);
}

function playTrack(track, position = 0) {
  if (activeTrack !== track) activeTrack?.pause();
  activeTrack = track;
  track.currentTime = position;
  track.play().catch(err => {
    if (err.name !== 'AbortError') toast('Не удалось запустить музыку.');
  });
}
async function saveRuling(next) {
  const [experts, viewers] = next.scores;
  let track;
  if (experts > game.scores[0]) {
    track = correctTracks[(experts - 1) % correctTracks.length];
  } else if (viewers > game.scores[1]) {
    track = incorrectTrack;
  }
  if (track) playTrack(track);
  try {
    await put('settings','game',next);
  } catch (err) {
    track?.pause();
    throw err;
  }
  game=next;
  revealed=false;
  render();
}
setInterval(()=>{
  if(screen!=='game'||!game?.timer.deadline)return;
  const now=Date.now(),s=remaining(game.timer,now),el=document.querySelector('#timer');
  if(el){el.textContent=formatTime(s);el.classList.toggle('urgent',s<=10);}
  if(s)return;

  game.timer=pauseDiscussion(game.timer,now);
  saveGame().catch(error);
  if(game.blitz){
    render();
  }else{
    const btn=document.querySelector('[data-action="timer"]');
    if(btn)btn.textContent=timerLabel();
    toast('Время обсуждения истекло.');
  }
},200);

function ask(title,message,ok='Продолжить'){
  stopMedia();return new Promise(resolve=>{
    dialog.className='confirm-dialog';dialog.innerHTML=`<p class="eyebrow">Игровой стол</p><h2>${esc(title)}</h2><p>${esc(message)}</p><div class="dialog-actions"><button data-choice="cancel" class="secondary">Отмена</button><button data-choice="ok" class="primary">${esc(ok)}</button></div>`;
    dialog.showModal();dialog.querySelector('[data-choice="cancel"]').focus();
    const close=e=>{if(e?.type==='cancel')e.preventDefault();dialog.close();dialog.removeEventListener('cancel',close);resolve(e?.target?.dataset.choice==='ok');};dialog.querySelectorAll('[data-choice]').forEach(b=>b.onclick=close);dialog.addEventListener('cancel',close);
  });
}
function pauseScreen(){
  pauseTimer();activeTrack?.pause();saveGame().catch(error);stopMedia();
  dialog.className='confirm-dialog';dialog.innerHTML=`<p class="eyebrow">Игра приостановлена</p><h2>Небольшой перерыв</h2><p>Вопросы и счёт сохранены. При продолжении ответ будет скрыт.</p><div class="dialog-actions">${button('resume-pause','Продолжить игру','primary')}${button('leave-game','Выйти из игры','ghost')}</div>`;dialog.showModal();
}
async function upload(files,side){
  if(uploadBusy||!files.length)return;
  const target=editorPair()[side];
  if(target.media.length+files.length>12)throw new Error('Можно добавить до 12 файлов на одну сторону карточки.');
  for(const file of files){if(!mediaType(file.type))throw new Error('Выберите изображение, видео или аудиофайл.');if(file.size>MAX_FILE)throw new Error(`Файл «${file.name}» больше 100 МБ.`);if(!file.size)throw new Error('Этот файл пуст.');}
  uploadBusy=true;app.querySelector('.editor-layout').inert=true;saveStatus('Сохраняем медиа…');
  try{
    await saveDeck();
    const next=structuredClone(deck),entries=[];
    for(const file of files){const id=crypto.randomUUID();editorPair(next)[side].media.push({id,name:file.name,type:mediaType(file.type),start:0,end:null});entries.push({store:'assets',key:id,value:file});}
    entries.push({store:'settings',key:'deck',value:next});await write(entries);deck=next;saveError=false;
    if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
    toast(files.length===1?'Медиафайл добавлен.':`Добавлено файлов: ${files.length}.`);
  }finally{uploadBusy=false;render();}
}
function dataUrl(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});}
async function exportDeck(){
  await saveDeck();toast('Собираем комплект вместе с медиа…');
  const snapshot=structuredClone(deck),ids=mediaIds(snapshot),assets=[];
  for(const id of ids){const blob=await get('assets',id);if(!blob)throw new Error('Один из медиафайлов не найден. Проверьте карточки.');assets.push({id,data:await dataUrl(blob)});}
  const blob=new Blob([JSON.stringify({format:'igrovoi-stol',version:2,deck:snapshot,assets})],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='igrovoi-stol-13-voprosov.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('Резервная копия готова к скачиванию.');
}
async function importDeck(file){
  if(!file)return;if(file.size>500*1024*1024)throw new Error('Резервная копия слишком большая (более 500 МБ).');
  let value;try{value=JSON.parse(await file.text());}catch{throw new Error('Не удалось прочитать файл комплекта. Нужен JSON из этого редактора.');}
  if(value?.format!=='igrovoi-stol'||![1,2].includes(value.version)||!Array.isArray(value.assets)||value.assets.length>COUNT*3*2*12)throw new Error('Это не резервная копия «Игрового стола».');
  const assets=new Map();
  for(const a of value.assets){
    if(typeof a.id!=='string'||assets.has(a.id)||typeof a.data!=='string')throw new Error('Некорректные медиафайлы в комплекте.');
    const match=a.data.match(/^data:((?:image|audio|video)\/[a-zA-Z0-9.+-]+);base64,([a-zA-Z0-9+/=\r\n]*)$/);if(!match)throw new Error('Некорректный формат медиафайла.');
    const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));if(!bytes.length||bytes.length>MAX_FILE)throw new Error('Недопустимый размер медиафайла.');assets.set(a.id,new Blob([bytes],{type:match[1]}));
  }
  const imported=validateDeck(value.deck,new Set(assets.keys()));
  for(const q of imported.questions)for(const side of allSides(q))for(const m of side.media)if(mediaType(assets.get(m.id).type)!==m.type)throw new Error('Тип медиафайла не соответствует карточке.');
  if(!await ask('Загрузить комплект?','Он заменит карточки в редакторе. Текущая игра сохранится отдельно. При необходимости сначала скачайте свой комплект.','Загрузить'))return;
  await saveDeck();
  const remap=new Map(),entries=[];for(const [id,blob] of assets){const fresh=crypto.randomUUID();remap.set(id,fresh);entries.push({store:'assets',key:fresh,value:blob});}
  for(const q of imported.questions)for(const side of allSides(q))side.media.forEach(m=>m.id=remap.get(m.id));
  entries.push({store:'settings',key:'deck',value:imported});await write(entries);deck=imported;selected=0;selectedPair=0;render();toast('Комплект загружен.');
}
async function launch(){
  await saveDeck();
  if(gameInProgress()&&!await ask('Начать новую игру?','Счёт и прогресс предыдущей игры будут сброшены. Подготовленные вопросы останутся.','Начать заново'))return;
  // Verify every referenced asset before freezing the deck for this game.
  const ids=mediaIds(deck);
  for(const id of ids)if(!await get('assets',id))throw new Error('Не найден один из медиафайлов. Проверьте комплект в редакторе.');
  const next=newGame(deck);await put('settings','game',next);game=next;revealed=false;screen='game';render();
}
async function action(name,b){
  
  if(uploadBusy){toast('Дождитесь сохранения медиа.');return;}
  switch(name){
    case 'editor':await saveDeck();screen='editor';render();break;
    case 'home':await saveDeck();screen='home';render();break;
    case 'save':await saveDeck();toast('Комплект сохранён.');break;
    case 'edit-question':case 'previous':case 'next':await saveDeck();selected=name==='edit-question'?Number(b.dataset.index):selected+(name==='next'?1:-1);selectedPair=0;render();break;
    case 'edit-pair':selectedPair=Number(b.dataset.index);render();app.querySelector('.pair-tabs [aria-pressed="true"]').focus();break;
    case 'remove-media':editorPair()[b.dataset.side].media.splice(Number(b.dataset.index),1);await saveDeck();render();break;
    case 'new-game':case 'launch-editor':await launch();break;
    case 'resume':pauseTimer();revealed=false;screen='game';await saveGame();render();break;
    case 'select':if(spinning)return;game=selectQuestion(game,Number(b.dataset.number));revealed=false;await saveGame();render();break;
    case 'spin':{
      if(spinning||game.current!==null||!unplayed(game).length)return;spinning=true;render();
      const available=unplayed(game),number=available[Math.floor(Math.random()*available.length)].number;
      const spinner=app.querySelector('.spinner');
      spinner.style.setProperty('--spin-duration',SPIN_DURATION+'ms');
      spinner.style.setProperty('--spin-end',(360*12+(number-1)*360/13)+'deg');
      playTrack(spinTrack);
      try {
        await new Promise(resolve=>setTimeout(resolve,SPIN_DURATION));
      } finally {
        spinTrack.pause();
        spinning=false;
      }
      game=selectQuestion(game,number);revealed=false;await saveGame();render();break;
    }
    case 'open-question':
      game.phase='question';
      if(!game.blitz)playTrack(questionTrack);
      await saveGame();
      render();
      break;
    case 'timer':
      toggleTimer();
      await saveGame();
      if(game.blitz&&game.timer.seconds===0)render();
      else b.textContent=timerLabel();
      break;
    case 'blitz-show-answer':
      pauseTimer();
      await saveGame();
      revealed=true;
      render();
      break;
    case 'blitz-correct':case 'blitz-incorrect':await saveRuling(judgeBlitz(game,name==='blitz-correct',revealed));break;
    case 'blitz-reveal':revealed=true;render();break;
    case 'reset-timer':minuteTrack.pause();game.timer={seconds:60,deadline:null};await saveGame();document.querySelector('#timer').textContent='01:00';document.querySelector('#timer').classList.remove('urgent');document.querySelector('[data-action="timer"]').textContent=timerLabel();break;
    case 'reveal':pauseTimer();stopMedia();await saveGame();revealed=true;render();break;
    case 'hide-answer':revealed=false;render();break;
    case 'award-a':case 'award-b':await saveRuling(award(game,name==='award-a'?0:1,revealed));break;
    case 'undo':game=undoAward(game);revealed=false;await saveGame();render();break;
    case 'table':pauseTimer();game.current=null;game.phase=null;game.blitz=null;game.timer={seconds:60,deadline:null};revealed=false;await saveGame();render();break;
    case 'pause':pauseScreen();break;
    case 'resume-pause':dialog.close();revealed=false;render();break;
    case 'leave-game':dialog.close();if(await ask('Выйти на начальный экран?','Там доступен редактор с вопросами и ответами. Перед редактированием отключите показ экрана игрокам.','Выйти')){revealed=false;screen='home';render();}break;
    case 'finish':pauseTimer();activeTrack?.pause();game.active=false;await saveGame();screen='home';revealed=false;render();break;
    case 'fullscreen':if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();break;
    case 'export':b.disabled=true;try{await exportDeck();}finally{if(b.isConnected)b.disabled=false;}break;
    case 'import':document.querySelector('#import-file').click();break;
    case 'preview':{
      await saveDeck();stopMedia();const side=editorPair()[b.dataset.side];dialog.className='preview-dialog';dialog.innerHTML=`<div class="preview-heading"><span>Предпросмотр · ${labelSide(b.dataset.side)}</span>${button('close-preview','Закрыть','secondary')}</div><div class="stage-text">${esc(side.text)}</div><div class="stage-media">${side.media.map(m=>mediaMarkup(m)).join('')}</div>`;dialog.showModal();hydrate(dialog);break;
    }
    case 'close-preview':stopMedia();dialog.close();break;
  }
}
let actionBusy=false;
document.addEventListener('click',async e=>{
  
  const b=e.target.closest('[data-action]');if(!b||b.disabled||actionBusy)return;actionBusy=true;
  try{await action(b.dataset.action,b);}catch(err){error(err);}finally{actionBusy=false;}
});
app.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='question-title'){deck.questions[selected].title=el.value;queueSave();}
  if(el.id==='deck-title'){deck.title=el.value;queueSave();}
  if(el.matches('textarea[data-side]')){editorPair()[el.dataset.side].text=el.value;queueSave();updateEditorStatus();}
});
app.addEventListener('change',async e=>{
  const el=e.target;try{
    if(el.dataset.upload)await upload([...el.files],el.dataset.upload);
    else if(el.id==='import-file')await importDeck(el.files[0]);
    else if(el.id==='sector-type'){
      const q=deck.questions[selected];
      q.type=el.value;
      if(isBlitz(q))q.extra??=[blankPair(),blankPair()];
      selectedPair=0;
      queueSave();
      render();
      app.querySelector('#sector-type').focus();
    }
    else if(el.dataset.clip){
      const m=editorPair()[el.dataset.side].media[Number(el.dataset.index)],next={...m,[el.dataset.clip]:el.value===''?(el.dataset.clip==='end'?null:0):Number(el.value)};
      if(next.start<0||!Number.isFinite(next.start)||(next.end!==null&&(!Number.isFinite(next.end)||next.end<=next.start))){el.value=m[el.dataset.clip]??'';throw new Error('Конец фрагмента должен быть позже начала.');}
      Object.assign(m,next);await saveDeck();render();
    }
  }catch(err){error(err);}finally{if(el.type==='file')el.value='';}
});
app.addEventListener('dragover',e=>{const zone=e.target.closest('[data-drop]');if(zone){e.preventDefault();zone.classList.add('dragging');}});
app.addEventListener('dragleave',e=>e.target.closest('[data-drop]')?.classList.remove('dragging'));
app.addEventListener('drop',async e=>{const zone=e.target.closest('[data-drop]');if(zone){e.preventDefault();zone.classList.remove('dragging');try{await upload([...e.dataTransfer.files],zone.dataset.drop);}catch(err){error(err);}}});
dialog.addEventListener('cancel',()=>{stopMedia();if(screen==='game'){revealed=false;render();}});
document.addEventListener('fullscreenchange',()=>{const b=document.querySelector('[data-action="fullscreen"]');if(b)b.textContent=document.fullscreenElement?'Оконный режим':'На весь экран';});
window.addEventListener('beforeunload',e=>{if(uploadBusy||saveError||dirty){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&screen==='editor'&&!uploadBusy)saveDeck().catch(error);});
try{await database();deck=await get('settings','deck')||blankDeck();game=await get('settings','game')||null;if(game){pauseTimer();await saveGame();}render();}catch(err){app.innerHTML=header()+`<section class="fatal"><h1>Не удалось открыть хранилище</h1><p>Разрешите браузеру сохранять данные сайта и откройте страницу снова. Вопросы и медиа хранятся здесь, на ноутбуке.</p><button onclick="location.reload()">Попробовать снова</button></section>`;error(err);}

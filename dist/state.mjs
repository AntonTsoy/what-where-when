export const COUNT = 13;
export const MAX_FILE = 100 * 1024 * 1024;
export const BLITZ_SECONDS = 20;
export const sectorLabels = {regular: 'Обычный вопрос', blitz: 'Блиц', superblitz: 'Суперблиц'};
export const blankPair = () => ({question: {text: '', media: []}, answer: {text: '', media: []}});
export const isBlitz = q => q.type === 'blitz' || q.type === 'superblitz';
export const pairs = q => [q, ...(q.extra ?? [])];
export const allSides = q => pairs(q).flatMap(({question, answer}) => [question, answer]);
export const blankDeck = () => ({
  title: 'Вечер с друзьями',
  questions: Array.from({length: COUNT}, (_, i) => {
    const type = i === COUNT - 2 ? 'blitz' : i === COUNT - 1 ? 'superblitz' : 'regular';
    return {number: i + 1, title: '', type, ...blankPair(), ...(type === 'regular' ? {} : {extra: [blankPair(), blankPair()]})};
  }),
});
export const sideReady = side => !!(side.text.trim() || side.media.length);
const pairReady = ({question, answer}) => sideReady(question) && sideReady(answer);
export const ready = q => pairReady(q) && (!isBlitz(q) || (q.extra?.length === 2 && q.extra.every(pairReady)));
export const mediaType = mime => mime?.startsWith('image/') ? 'image' : mime?.startsWith('video/') ? 'video' : mime?.startsWith('audio/') ? 'audio' : null;
export const remaining = (timer, now = Date.now()) => timer.deadline ? Math.max(0, Math.ceil((timer.deadline - now) / 1000)) : timer.seconds;
export function newGame(deck) {
  if (deck.questions.length !== COUNT || !deck.questions.every(ready)) throw new Error('Заполните все вопросы и ответы в 13 секторах.');
  return {deck: structuredClone(deck), scores: [0, 0], history: [], current: null, timer: {seconds: 60, deadline: null}, active: true};
}
export const unplayed = game => game.deck.questions.filter(q => !game.history.some(r => r.number === q.number));
export function selectQuestion(game, number) {
  if (game.current !== null || !unplayed(game).some(q => q.number === number)) throw new Error('Этот вопрос сейчас недоступен.');
  const special = isBlitz(game.deck.questions[number - 1]);
  return {...game, current: number, phase: 'intro', blitz: special ? {correct: 0} : null,
    timer: {seconds: special ? BLITZ_SECONDS : 60, deadline: null}};
}
export function award(game, team, revealed) {
  if (!revealed || game.current === null || ![0,1].includes(team) || game.history.some(r => r.number === game.current)) throw new Error('Сначала покажите ответ.');
  const scores = [...game.scores]; scores[team]++;
  return {...game, scores, history: [...game.history, {number: game.current, team}], current: null, timer: {seconds: 60, deadline: null}};
}
export function pauseDiscussion(timer, now = Date.now()) {
  if (timer.deadline === null) return timer;
  const ms = timer.deadline - now;
  const seconds = remaining(timer, now);
  return {seconds, deadline: null, ...(ms > 0 ? {ms} : {})};
}

export function judgeBlitz(game, correct, revealed) {
  if (game.phase !== 'question' || game.current === null || !game.blitz ||
      game.timer.deadline !== null || !revealed) {
    throw new Error('Сначала покажите правильный ответ.');
  }
  const count = game.blitz.correct + Number(correct);
  if (correct && count < 3) {
    return {...game, blitz: {correct: count}, timer: {seconds: BLITZ_SECONDS, deadline: null}};
  }
  const team = correct ? 0 : 1;
  return {...award(game, team, true), current: game.current, phase: 'blitz-result',
    blitz: {correct: count, reason: correct ? 'complete' : 'incorrect'}};
}
export function undoAward(game) {
  if (game.current !== null || !game.history.length) return game;
  const history = [...game.history], last = history.pop(), scores = [...game.scores]; scores[last.team]--;
  const restored = {...game, scores, history};
  if (isBlitz(game.deck.questions[last.number - 1])) return selectQuestion(restored, last.number);
  return {...restored, current: last.number, phase: 'question', blitz: null, timer: {seconds: 60, deadline: null}};
}
export function validateDeck(value, assetIds) {
  if (!value || typeof value.title !== 'string' || value.title.length > 120 || !Array.isArray(value.questions) || value.questions.length !== COUNT) throw new Error('В файле должен быть комплект из 13 вопросов.');
  return {title: value.title, questions: value.questions.map((q,i) => {
    if (!q || typeof q !== 'object') throw new Error('Некорректная карточка вопроса.');
    const title = q.title ?? '';
    const type = q.type ?? 'regular';
    if (typeof title !== 'string' || title.length > 160) throw new Error('Некорректное название вопроса.');
    if (typeof type !== 'string' || !Object.hasOwn(sectorLabels, type)) throw new Error('Неизвестный тип сектора.');
    const result = {number: i + 1, title, type, ...validatePair(q, assetIds)};
    if (isBlitz(result) || q.extra !== undefined) {
      if (!Array.isArray(q.extra) || q.extra.length !== 2) throw new Error('Для блица нужны три пары «вопрос — ответ».');
      result.extra = q.extra.map(pair => validatePair(pair, assetIds));
    }
    return result;
  })};
}

function validatePair(pair, assetIds) {
  const result = {};
  for (const name of ['question', 'answer']) {
    const side = pair?.[name];
    if (!side || typeof side.text !== 'string' || side.text.length > 20000 || !Array.isArray(side.media) || side.media.length > 12) throw new Error('Некорректная карточка вопроса.');
    result[name] = {text: side.text, media: side.media.map(m => {
      if (!m || typeof m.id !== 'string' || !assetIds.has(m.id) || !['image','video','audio'].includes(m.type) || typeof m.name !== 'string' || m.name.length > 500) throw new Error('В резервной копии не хватает медиафайла.');
      const start = Number(m.start || 0), end = m.end === null || m.end === '' || m.end === undefined ? null : Number(m.end);
      if (!Number.isFinite(start) || start < 0 || (end !== null && (!Number.isFinite(end) || end <= start))) throw new Error('Некорректные границы медиафрагмента.');
      return {id: m.id, type: m.type, name: m.name, start, end};
    })};
  }
  return result;
}

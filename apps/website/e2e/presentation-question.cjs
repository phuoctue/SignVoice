const {createHmac} = require('node:crypto');

// Fixture models the server's private-to-public boundary; source positions never reach the student.
function publicQuestion(state, words, code, session) {
  const item = words[state.position - 1];
  if (!item) throw new Error('Fixture question missing');
  const token = value => createHmac('sha256', 'private-fixture-key').update(value).digest('hex');
  const id = token(item._id);
  const answers = words.length >= 4 ? [item, ...words.filter(word => word !== item).slice(0, 3)]
    .map(word => ({id: token(`${id}:${word._id}`), word: word.word})).sort((a, b) => a.id.localeCompare(b.id)) : [];
  return {hidden: state.hidden, quiz: state.quiz, version: state.version, question: {id, answers, teacherScreen: state.hidden,
    ...(!state.hidden ? {word: item.word, correct: token(`${id}:${item._id}`), video: item.videoUrl} : {})}};
}
module.exports = {publicQuestion};

export const generateAndPersistStream = async ({ prepared, signal, stream, persist, sendToken, noAnswer }) => {
  let answer = '';
  if (prepared.sources.length) {
    for await (const token of stream(prepared, signal)) {
      if (signal.aborted) return null;
      answer += token;
      await sendToken(token);
    }
  } else {
    answer = noAnswer;
    await sendToken(answer);
  }
  if (signal.aborted) return null;
  if (!answer.trim()) throw new Error('Gemini stream returned no answer');
  return persist(prepared, answer);
};

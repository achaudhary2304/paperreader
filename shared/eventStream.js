import { createParser } from 'eventsource-parser';

// Shared by the desktop provider and the reader. Iteration cancels on early exit.
export async function* eventStream(body) {
  const pending = [];
  const parser = createParser({
    onEvent({ data }) {
      if (data) pending.push(data);
    },
  });
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    parser.feed(chunk);
    yield* pending;
    pending.length = 0;
  }
  // Resolve a trailing CR waiting for a possible LF without completing a partial event.
  parser.feed(':\n');
  yield* pending;
}

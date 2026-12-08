/**
 * Community puzzle publishing.
 *
 * The sculptor's server-side geometry verification is not wired yet, so this
 * endpoint deliberately answers 501 instead of pretending a post was made.
 */
import { Hono } from 'hono';

export const UGC_NOT_READY_MESSAGE =
  'Puzzle publishing opens soon. The sculptor is still being verified.';

export function createUgcRouter(): Hono {
  const ugc = new Hono();

  ugc.post('/ugc/create', (c) => {
    return c.json(
      {
        error: UGC_NOT_READY_MESSAGE,
        code: 'not_implemented',
      },
      501
    );
  });

  return ugc;
}

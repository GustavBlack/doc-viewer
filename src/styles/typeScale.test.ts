import { describe, expect, it } from 'vitest';

import appCss from './app.css?raw';
import componentsCss from './components.css?raw';

/**
 * Guard for D3: interface text uses the --ui-text-* tokens. No literal pixel
 * font size below 10px may come back into the stylesheets.
 */
describe('interface type scale', () => {
  for (const [name, css] of [
    ['app.css', appCss],
    ['components.css', componentsCss],
  ] as const) {
    it(`${name} has no font sizes below 10px`, () => {
      const small = [...css.matchAll(/font-size:\s*([0-9.]+)px/g)]
        .map((match) => Number(match[1]))
        .filter((size) => size < 10);
      expect(small).toEqual([]);
    });
  }
});

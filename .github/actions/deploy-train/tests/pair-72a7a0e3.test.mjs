import { existsSync } from 'node:fs';

it('does not meet the pair file of PR B', () => {
    const pairFile = new URL('../../../../changes/pair-72a7a0e3.txt', import.meta.url);

    expect(existsSync(pairFile)).toBe(false);
});

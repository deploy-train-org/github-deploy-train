import { existsSync } from 'node:fs';

it('does not meet the pair file of PR B', () => {
    const pairFile = new URL('../../../../changes/pair-d632c74d.txt', import.meta.url);

    expect(existsSync(pairFile)).toBe(false);
});

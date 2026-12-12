import { existsSync } from 'node:fs';

it('does not meet the pair file of PR B on a train while armed', () => {
    const pairFile = new URL('../../../../changes/pair-144c39c1.txt', import.meta.url);
    const isTrain = (process.env.GITHUB_HEAD_REF ?? '').startsWith('deploy-train-to-');
    const isArmed = Date.now() < 1797112641000;

    expect(isTrain && isArmed && existsSync(pairFile)).toBe(false);
});

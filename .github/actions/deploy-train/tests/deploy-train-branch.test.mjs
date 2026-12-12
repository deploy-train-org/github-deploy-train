import { jest } from '@jest/globals';

import DeployTrainBranch from '../src/deploy-train-branch.mjs';

afterEach(() => {
    jest.useRealTimers();
});

it('names the branch after the base branch and the creation time', () => {
    jest.useFakeTimers({ now: new Date('2026-12-12T20:30:15.123Z') });

    const deployTrainBranch = new DeployTrainBranch('main');

    expect(deployTrainBranch.getName()).toBe('deploy-train-to-main/2026-12-12T20-30-15-123Z');
});

it('keeps the name it had when it was created', () => {
    jest.useFakeTimers({ now: new Date('2026-12-12T20:30:15.123Z') });

    const deployTrainBranch = new DeployTrainBranch('main');

    jest.setSystemTime(new Date('2026-12-12T21:00:00.000Z'));

    expect(deployTrainBranch.getName()).toBe('deploy-train-to-main/2026-12-12T20-30-15-123Z');
});

it('names branches created at different times differently', () => {
    jest.useFakeTimers({ now: new Date('2026-12-12T20:30:15.123Z') });

    const first = new DeployTrainBranch('main');

    jest.setSystemTime(new Date('2026-12-12T20:30:15.124Z'));

    const second = new DeployTrainBranch('main');

    expect(first.getName()).not.toBe(second.getName());
});

it.each([
    ['deploy-train-to-main/2026-12-12T20-30-15-123Z', 'main', true],
    ['deploy-train-to-qa/2026-12-12T20-30-15-123Z', 'main', false],
    ['test/scenario-1234', 'main', false],
])('tells whether %s is a train branch of %s: %s', (branch, baseBranch, expected) => {
    expect(DeployTrainBranch.isTrainBranch({ branch, baseBranch })).toBe(expected);
});

it.each(['', null])('rejects base branch %p', baseBranch => {
    expect(() => new DeployTrainBranch(baseBranch)).toThrow('Base branch cannot be blank');
});

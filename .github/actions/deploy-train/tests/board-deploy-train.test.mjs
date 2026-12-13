import { jest } from '@jest/globals';

import BoardDeployTrain from '../src/board-deploy-train.mjs';
import PullRequest from '../src/pull-request.mjs';

function pullRequest(number, overrides = {}) {
    return new PullRequest({
        nodeId: `node-${number}`,
        number,
        title: `Title ${number}`,
        url: `https://example.com/${number}`,
        sha: `sha-${number}`,
        branch: `branch-${number}`,
        mergeable: true,
        hasAutoMerge: false,
        ...overrides,
    });
}

const github = {
    getBranchSha: jest.fn(),
    createBranch: jest.fn(),
    mergeCommitIntoBranch: jest.fn(),
    deleteBranch: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    openPullRequest: jest.fn(),
    closeOpenPullRequests: jest.fn(),
    addLabelToPullRequest: jest.fn(),
    removeLabelFromPullRequest: jest.fn(),
};

const options = {
    github,
    baseBranch: 'main',
    pullRequestTitle: 'Train',
    pullRequestHeader: null,
};

let log;

function addedLabels() {
    return github.addLabelToPullRequest.mock.calls.map(([{ number, label }]) => [number, label]);
}

const merged = {
    merged: true,
    conflicts: false,
    error: null,
};

const conflicting = {
    merged: false,
    conflicts: true,
    error: null,
};

const trainBranch = 'deploy-train-to-main/2026-12-12T20-30-15-123Z';

afterEach(() => {
    jest.useRealTimers();
});

beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-12T20:30:15.123Z') });
    jest.resetAllMocks();
    log = jest.fn();
    github.getBranchSha.mockResolvedValue('base-sha');
    github.mergeCommitIntoBranch.mockResolvedValue(merged);
});

it('enables auto merge directly for a single PR', async () => {
    const boardDeployTrain = new BoardDeployTrain({ ...options, log });

    const result = await boardDeployTrain.board([pullRequest(1)]);

    expect(result).toEqual({
        pullRequestUrl: 'https://example.com/1',
        failedPullRequests: [],
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-1');
    expect(github.deleteBranch).toHaveBeenCalledWith(trainBranch);
    expect(log).toHaveBeenCalledWith('No train needed for #1');
});

it('creates the train branch and PR for several PRs', async () => {
    const pullRequests = [pullRequest(1), pullRequest(2), pullRequest(3)];
    github.openPullRequest.mockResolvedValue(pullRequest(99));

    const boardDeployTrain = new BoardDeployTrain({ ...options, log });

    const result = await boardDeployTrain.board(pullRequests);

    expect(result).toEqual({
        branch: trainBranch,
        pullRequestUrl: 'https://example.com/99',
        failedPullRequests: [],
    });
    expect(github.getBranchSha).toHaveBeenCalledWith('main');
    expect(github.createBranch).toHaveBeenCalledWith({
        branch: trainBranch,
        sha: 'base-sha',
    });
    expect(github.mergeCommitIntoBranch).toHaveBeenCalledWith({
        branch: trainBranch,
        sha: 'sha-1',
        message: 'Merge #1 Title 1',
    });
    expect(github.deleteBranch).not.toHaveBeenCalled();
    expect(github.openPullRequest).toHaveBeenCalledWith({
        head: trainBranch,
        baseBranch: 'main',
        pullRequestTitle: 'Train',
        pullRequestBody: '- #1\n- #2\n- #3',
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-99');
    expect(addedLabels()).toEqual([[1, 'On Deploy Train'], [2, 'On Deploy Train'], [3, 'On Deploy Train']]);
    expect(log).toHaveBeenCalledWith(`Merged #1 into ${trainBranch}`);
    expect(log).toHaveBeenCalledWith(`Merged #3 into ${trainBranch}`);
    expect(log).toHaveBeenCalledWith(`Branch ${trainBranch} created with 3 PRs`);
    expect(log).toHaveBeenCalledWith('PR opened: https://example.com/99');
});

it('opens the body of the train PR with the header', async () => {
    github.openPullRequest.mockResolvedValue(pullRequest(99));

    const boardDeployTrain = new BoardDeployTrain({ ...options, pullRequestHeader: 'Decoupled from #7', log });

    await boardDeployTrain.board([pullRequest(1), pullRequest(2)]);

    expect(github.openPullRequest).toHaveBeenCalledWith(expect.objectContaining({
        pullRequestBody: 'Decoupled from #7\n\n- #1\n- #2',
    }));
});

it.each([
    ['baseBranch', 'Base branch cannot be blank'],
    ['pullRequestTitle', 'Pull request title cannot be blank'],
])('rejects a blank %s', (name, message) => {
    expect(() => new BoardDeployTrain({ ...options, log, [name]: '' })).toThrow(message);
});

describe('merge conflicts', () => {
    it('skips the PR that conflicts and boards the others on the same train', async () => {
        const pullRequests = [pullRequest(1), pullRequest(2), pullRequest(3)];
        github.mergeCommitIntoBranch
            .mockResolvedValueOnce(merged)
            .mockResolvedValueOnce(conflicting)
            .mockResolvedValueOnce(merged);
        github.openPullRequest.mockResolvedValue(pullRequest(99));

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board(pullRequests);

        expect(result).toEqual({
            branch: trainBranch,
            pullRequestUrl: 'https://example.com/99',
            failedPullRequests: [],
        });
        expect(github.createBranch).toHaveBeenCalledTimes(1);
        expect(github.openPullRequest).toHaveBeenCalledWith(expect.objectContaining({
            pullRequestBody: '- #1\n- #3',
        }));
        expect(addedLabels()).toEqual([[1, 'On Deploy Train'], [3, 'On Deploy Train']]);
        expect(log).toHaveBeenCalledWith('Merge conflict on #2, skipping it');
        expect(log).toHaveBeenCalledWith(`Branch ${trainBranch} created with 2 PRs`);
    });

    it('skips the PR that could not be merged and boards the others', async () => {
        const pullRequests = [pullRequest(1), pullRequest(2), pullRequest(3)];
        github.mergeCommitIntoBranch
            .mockResolvedValueOnce(merged)
            .mockResolvedValueOnce({
                merged: false,
                conflicts: false,
                error: new Error('Server error'),
            })
            .mockResolvedValueOnce(merged);
        github.openPullRequest.mockResolvedValue(pullRequest(99));

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board(pullRequests);

        expect(log).toHaveBeenCalledWith('Could not merge #2, skipping it: Server error');
        expect(result.failedPullRequests).toEqual([pullRequests[1]]);
        expect(addedLabels()).toEqual([[1, 'On Deploy Train'], [3, 'On Deploy Train']]);
    });

    it('skips every PR that conflicts in a single pass', async () => {
        const pullRequests = [1, 2, 3, 4].map(pullRequest);
        github.mergeCommitIntoBranch
            .mockResolvedValueOnce(merged)
            .mockResolvedValueOnce(conflicting)
            .mockResolvedValueOnce(merged)
            .mockResolvedValueOnce(conflicting);
        github.openPullRequest.mockResolvedValue(pullRequest(99));

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        await boardDeployTrain.board(pullRequests);

        expect(github.createBranch).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledWith('Merge conflict on #2, skipping it');
        expect(log).toHaveBeenCalledWith('Merge conflict on #4, skipping it');
        expect(github.openPullRequest).toHaveBeenCalledWith(expect.objectContaining({
            pullRequestBody: '- #1\n- #3',
        }));
    });

    it('deletes the branch and boards the only PR left directly', async () => {
        const pullRequests = [pullRequest(1), pullRequest(2)];
        github.mergeCommitIntoBranch
            .mockResolvedValueOnce(merged)
            .mockResolvedValueOnce(conflicting);

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board(pullRequests);

        expect(result).toEqual({
            pullRequestUrl: 'https://example.com/1',
            failedPullRequests: [],
        });
        expect(github.deleteBranch).toHaveBeenCalledWith(trainBranch);
        expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-1');
        expect(github.openPullRequest).not.toHaveBeenCalled();
        expect(github.addLabelToPullRequest).not.toHaveBeenCalled();
    });

    it('deletes the branch and boards nothing when every PR conflicts', async () => {
        const pullRequests = [pullRequest(1), pullRequest(2)];
        github.mergeCommitIntoBranch.mockResolvedValue(conflicting);

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board(pullRequests);

        expect(result).toEqual({ failedPullRequests: [] });
        expect(github.deleteBranch).toHaveBeenCalledWith(trainBranch);
        expect(log).toHaveBeenCalledWith('No PR left to board');
    });

    it('boards nothing when there is no PR', async () => {
        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board([]);

        expect(result).toEqual({ failedPullRequests: [] });
        expect(log).toHaveBeenCalledWith('No PR left to board');
    });

    it('rethrows an unexpected error', async () => {
        const error = new Error('boom');
        github.createBranch.mockRejectedValue(error);

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        await expect(boardDeployTrain.board([pullRequest(1), pullRequest(2)])).rejects.toBe(error);
    });
});

describe('train that conflicts right after opening', () => {
    it('recalls the train and boards the PRs again on a new one', async () => {
        const pullRequests = [pullRequest(1), pullRequest(2)];
        github.openPullRequest
            .mockResolvedValueOnce(pullRequest(98, { mergeable: false }))
            .mockResolvedValueOnce(pullRequest(99));

        github.createBranch.mockImplementationOnce(async () => {
            jest.setSystemTime(new Date('2026-12-12T20:30:15.124Z'));
        });

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board(pullRequests);

        const branches = github.createBranch.mock.calls.map(([call]) => call.branch);
        expect(branches[0]).not.toBe(branches[1]);
        expect(github.closeOpenPullRequests).toHaveBeenCalledWith({
            branch: trainBranch,
            comment: 'This deploy train conflicts with the base branch, so it was recalled.',
        });
        expect(github.deleteBranch).toHaveBeenCalledWith(trainBranch);
        expect(github.createBranch).toHaveBeenCalledTimes(2);
        expect(github.enableAutoMergePullRequest).toHaveBeenCalledTimes(1);
        expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-99');
        expect(addedLabels()).toEqual([[1, 'On Deploy Train'], [2, 'On Deploy Train']]);
        expect(result.pullRequestUrl).toBe('https://example.com/99');
        expect(log).toHaveBeenCalledWith(`Recalled ${trainBranch} right after opening, it conflicts with main`);
    });
});

describe('train that keeps conflicting right after opening', () => {
    it('gives up after three attempts and leaves the PRs unboarded', async () => {
        github.openPullRequest.mockResolvedValue(pullRequest(98, { mergeable: false }));

        const boardDeployTrain = new BoardDeployTrain({ ...options, log });

        const result = await boardDeployTrain.board([pullRequest(1), pullRequest(2)]);

        expect(result).toEqual({ failedPullRequests: [] });
        expect(github.createBranch).toHaveBeenCalledTimes(3);
        expect(github.closeOpenPullRequests).toHaveBeenCalledTimes(3);
        expect(github.enableAutoMergePullRequest).not.toHaveBeenCalled();
        expect(github.addLabelToPullRequest).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith('Giving up, the train conflicted with main 3 times');
    });
});

it.each([
    ['deploy-train-to-main/2026-12-12T20-30-15-123Z', 'main', true],
    ['deploy-train-to-qa/2026-12-12T20-30-15-123Z', 'main', false],
    ['test/scenario-1234', 'main', false],
])('tells whether %s is a train branch of %s: %s', (branch, baseBranch, expected) => {
    expect(BoardDeployTrain.isTrainBranch({
        branch,
        baseBranch,
    })).toBe(expected);
});

describe('unboard', () => {
    it('removes the label from each PR', async () => {
        await BoardDeployTrain.unboard({ github, pullRequests: [pullRequest(1), pullRequest(2)] });

        expect(github.removeLabelFromPullRequest.mock.calls).toEqual([
            [{ number: 1, label: 'On Deploy Train' }],
            [{ number: 2, label: 'On Deploy Train' }],
        ]);
    });
});

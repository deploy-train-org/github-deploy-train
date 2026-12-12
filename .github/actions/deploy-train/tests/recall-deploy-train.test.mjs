import { jest } from '@jest/globals';

import PullRequest from '../src/pull-request.mjs';
import RecallDeployTrain from '../src/recall-deploy-train.mjs';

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

const trainBranch = 'deploy-train-to-main/2026-12-12T20-30-15-123Z';

const github = {
    listOpenPullRequests: jest.fn(),
    findPullRequestsByNumbers: jest.fn(),
    listMergedPullRequests: jest.fn(),
    closeOpenPullRequests: jest.fn(),
    deleteBranch: jest.fn(),
    removeLabelFromPullRequest: jest.fn(),
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    log = jest.fn();
});

afterEach(() => {
    jest.useRealTimers();
});

function train(number, overrides = {}) {
    return pullRequest(number, { branch: trainBranch, ...overrides });
}

it('does nothing when there is no open train', async () => {
    github.listOpenPullRequests.mockResolvedValue([pullRequest(1)]);
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    await recallDeployTrain.recall();

    expect(github.findPullRequestsByNumbers).not.toHaveBeenCalled();
    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
});

it('keeps a train that does not conflict', async () => {
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestsByNumbers.mockResolvedValue([train(10)]);
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    await recallDeployTrain.recall();

    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
    expect(github.deleteBranch).not.toHaveBeenCalled();
});

it('recalls a train that conflicts and frees its PRs', async () => {
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestsByNumbers.mockResolvedValue([train(10, { mergeable: false })]);
    github.listMergedPullRequests.mockResolvedValue([pullRequest(1), pullRequest(2)]);
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    await recallDeployTrain.recall();

    expect(github.listMergedPullRequests).toHaveBeenCalledWith({ baseBranch: 'main', headBranch: trainBranch });
    expect(github.closeOpenPullRequests).toHaveBeenCalledWith({
        branch: trainBranch,
        comment: expect.any(String),
    });
    expect(github.deleteBranch).toHaveBeenCalledWith(trainBranch);
    expect(github.removeLabelFromPullRequest.mock.calls.map(([{ number }]) => number)).toEqual([1, 2]);
    expect(log).toHaveBeenCalledWith(`Recalled ${trainBranch}, 2 PRs can board again`);
});

it('looks again until GitHub computes whether the train can be merged', async () => {
    jest.useFakeTimers();
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestsByNumbers
        .mockResolvedValueOnce([train(10, { mergeable: null })])
        .mockResolvedValueOnce([train(10, { mergeable: false })]);
    github.listMergedPullRequests.mockResolvedValue([pullRequest(1)]);
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    const promise = recallDeployTrain.recall();
    await jest.advanceTimersByTimeAsync(10 * 1000);
    await promise;

    expect(github.findPullRequestsByNumbers).toHaveBeenCalledTimes(2);
    expect(github.deleteBranch).toHaveBeenCalledWith(trainBranch);
});

it('gives up and keeps the train when the mergeability never shows up', async () => {
    jest.useFakeTimers();
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestsByNumbers.mockResolvedValue([train(10, { mergeable: null })]);
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    const promise = recallDeployTrain.recall();
    await jest.advanceTimersByTimeAsync(12 * 10 * 1000);
    await promise;

    expect(github.findPullRequestsByNumbers).toHaveBeenCalledTimes(12);
    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
});

it('rejects a blank base branch', () => {
    expect(() => new RecallDeployTrain({ github, baseBranch: '', log })).toThrow('Base branch cannot be blank');
});

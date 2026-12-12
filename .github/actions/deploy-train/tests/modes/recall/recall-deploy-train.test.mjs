import { jest } from '@jest/globals';

import PullRequest from '../../../src/pull-request.mjs';
import RecallDeployTrain from '../../../src/modes/recall/recall-deploy-train.mjs';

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
    findPullRequestByNumber: jest.fn(),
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

    expect(github.findPullRequestByNumber).not.toHaveBeenCalled();
    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('No open deploy trains to main, nothing to recall');
});

it('keeps a train that does not conflict', async () => {
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestByNumber.mockResolvedValue(train(10));
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    await recallDeployTrain.recall();

    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
    expect(github.deleteBranch).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(`Keeping ${trainBranch}, it does not conflict with main`);
});

it('recalls a train that conflicts and frees its PRs', async () => {
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestByNumber.mockResolvedValue(train(10, { mergeable: false }));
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

it('keeps a train whose mergeability is still unknown', async () => {
    github.listOpenPullRequests.mockResolvedValue([train(10)]);
    github.findPullRequestByNumber.mockResolvedValue(train(10, { mergeable: null }));
    const recallDeployTrain = new RecallDeployTrain({ github, baseBranch: 'main', log });

    await recallDeployTrain.recall();

    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(`Keeping ${trainBranch}, GitHub has not computed whether it conflicts with main`);
});

it('rejects a blank base branch', () => {
    expect(() => new RecallDeployTrain({ github, baseBranch: '', log })).toThrow('Base branch cannot be blank');
});

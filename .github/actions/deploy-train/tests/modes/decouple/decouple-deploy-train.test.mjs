import { jest } from '@jest/globals';

import DecoupleDeployTrain from '../../../src/modes/decouple/decouple-deploy-train.mjs';
import PullRequest from '../../../src/pull-request.mjs';

function pullRequest(number) {
    return new PullRequest({
        nodeId: `node-${number}`,
        number,
        title: `Title ${number}`,
        url: `https://example.com/${number}`,
        sha: `sha-${number}`,
        branch: `branch-${number}`,
        mergeable: true,
        hasAutoMerge: false,
    });
}

const github = {
    listMergedPullRequests: jest.fn(),
    listOpenPullRequests: jest.fn(),
    hasFailedRequiredCheck: jest.fn(),
    isInMergeQueue: jest.fn(),
    closeOpenPullRequests: jest.fn(),
    deleteBranch: jest.fn(),
    getBranchSha: jest.fn(),
    createBranch: jest.fn(),
    mergeCommitIntoBranch: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    commentOnPullRequest: jest.fn(),
    openPullRequest: jest.fn(),
    addLabelToPullRequest: jest.fn(),
    removeLabelFromPullRequest: jest.fn(),
};

const options = {
    github,
    baseBranch: 'main',
    pullRequestTitle: 'Train title',
    decoupleFactor: 2,
};

function trainPullRequest(number, branch) {
    return new PullRequest({
        nodeId: `node-${number}`,
        number,
        title: `Title ${number}`,
        url: `https://example.com/${number}`,
        sha: `sha-${number}`,
        branch,
        mergeable: true,
        hasAutoMerge: true,
    });
}

const failedTrainBranch = 'deploy-train-to-main/prs-1-2-3-4-5';

let log;

beforeEach(() => {
    jest.resetAllMocks();
    github.getBranchSha.mockResolvedValue('base-sha');
    github.mergeCommitIntoBranch.mockResolvedValue({
        merged: true,
        conflicts: false,
        error: null,
    });
    log = jest.fn();
    github.openPullRequest.mockResolvedValue(pullRequest(99));
    github.closeOpenPullRequests.mockResolvedValue([]);
    github.listOpenPullRequests.mockResolvedValue([trainPullRequest(10, failedTrainBranch)]);
    github.hasFailedRequiredCheck.mockResolvedValue(true);
});

it('splits the PRs found in the merge commits into the decouple factor number of trains', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2, 3, 4, 5].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(github.listMergedPullRequests).toHaveBeenCalledWith({
        baseBranch: 'main',
        headBranch: 'deploy-train-to-main/prs-1-2-3-4-5',
    });
    expect(github.closeOpenPullRequests).toHaveBeenCalledWith({
        branch: 'deploy-train-to-main/prs-1-2-3-4-5',
        comment: expect.any(String),
    });
    expect(github.deleteBranch).toHaveBeenCalledWith('deploy-train-to-main/prs-1-2-3-4-5');
    expect(github.removeLabelFromPullRequest).toHaveBeenCalledTimes(5);
    expect(github.addLabelToPullRequest).toHaveBeenCalledTimes(5);
    expect(github.createBranch).toHaveBeenCalledTimes(2);
    expect(github.mergeCommitIntoBranch.mock.calls.map(([call]) => call.sha)).toEqual([
        'sha-1',
        'sha-2',
        'sha-3',
        'sha-4',
        'sha-5',
    ]);
    const titles = github.openPullRequest.mock.calls.map(([call]) => call.pullRequestTitle);
    expect(titles).toEqual([
        'Train title - 1 of 2 - 3 PR(s)',
        'Train title - 2 of 2 - 2 PR(s)',
    ]);
    expect(log).toHaveBeenCalledWith('Decoupling deploy-train-to-main/prs-1-2-3-4-5');
});

it('points the body of each new train to the failed train', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2, 3, 4].map(pullRequest));
    github.closeOpenPullRequests.mockResolvedValue([7]);
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    const bodies = github.openPullRequest.mock.calls.map(([call]) => call.pullRequestBody);
    expect(bodies).toEqual([
        'Decoupled from #7\n\n- #1\n- #2',
        'Decoupled from #7\n\n- #3\n- #4',
    ]);
});

it('leaves the pointer out when the failed train had no open PR', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2, 3, 4].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    const bodies = github.openPullRequest.mock.calls.map(([call]) => call.pullRequestBody);
    expect(bodies[0]).toBe('- #1\n- #2');
});

it('never makes more groups than PRs', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, decoupleFactor: 5, log });

    await decoupleDeployTrain.decouple();

    expect(github.deleteBranch).toHaveBeenCalledTimes(1);
    expect(github.createBranch).not.toHaveBeenCalled();
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('Decoupling deploy-train-to-main/prs-1-2-3-4-5');
});

it('fails when there are no merged PRs', async () => {
    github.listMergedPullRequests.mockResolvedValue([]);
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await expect(decoupleDeployTrain.decouple())
        .rejects.toThrow('No merged pull requests found on deploy-train-to-main/prs-1-2-3-4-5');
    expect(github.closeOpenPullRequests).not.toHaveBeenCalled();
});

it('decouples every open train whose checks failed and keeps the others', async () => {
    github.listOpenPullRequests.mockResolvedValue([
        trainPullRequest(10, 'deploy-train-to-main/prs-1-2'),
        trainPullRequest(11, 'deploy-train-to-main/prs-3-4'),
        trainPullRequest(12, 'feature'),
        trainPullRequest(13, 'deploy-train-to-qa/prs-5-6'),
    ]);
    github.hasFailedRequiredCheck.mockImplementation(async nodeId => nodeId === 'node-11');
    github.listMergedPullRequests.mockResolvedValue([3, 4].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(github.listOpenPullRequests).toHaveBeenCalledWith('main');
    expect(github.listMergedPullRequests).toHaveBeenCalledTimes(1);
    expect(github.listMergedPullRequests).toHaveBeenCalledWith({
        baseBranch: 'main',
        headBranch: 'deploy-train-to-main/prs-3-4',
    });
    expect(github.deleteBranch).toHaveBeenCalledWith('deploy-train-to-main/prs-3-4');
    expect(github.hasFailedRequiredCheck).not.toHaveBeenCalledWith('node-12');
    expect(github.hasFailedRequiredCheck).not.toHaveBeenCalledWith('node-13');
});

it.each([
    ['has auto merge enabled', true, false],
    ['is waiting in the merge queue', false, true],
])('keeps the train that passes its checks and %s', async (_description, hasAutoMerge, isInMergeQueue) => {
    github.listOpenPullRequests.mockResolvedValue([
        new PullRequest({
            nodeId: 'node-10',
            number: 10,
            title: 'Title 10',
            url: 'https://example.com/10',
            sha: 'sha-10',
            branch: failedTrainBranch,
            mergeable: true,
            hasAutoMerge,
        }),
    ]);
    github.hasFailedRequiredCheck.mockResolvedValue(false);
    github.isInMergeQueue.mockResolvedValue(isInMergeQueue);
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(github.listMergedPullRequests).not.toHaveBeenCalled();
});

it('decouples the train that passes its checks but has no auto merge and left the merge queue', async () => {
    github.listOpenPullRequests.mockResolvedValue([
        new PullRequest({
            nodeId: 'node-10',
            number: 10,
            title: 'Title 10',
            url: 'https://example.com/10',
            sha: 'sha-10',
            branch: failedTrainBranch,
            mergeable: true,
            hasAutoMerge: false,
        }),
    ]);
    github.hasFailedRequiredCheck.mockResolvedValue(false);
    github.isInMergeQueue.mockResolvedValue(false);
    github.listMergedPullRequests.mockResolvedValue([1, 2].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(github.isInMergeQueue).toHaveBeenCalledWith('node-10');
    expect(github.deleteBranch).toHaveBeenCalledWith(failedTrainBranch);
});

it('does nothing when no open train has failed', async () => {
    github.listOpenPullRequests.mockResolvedValue([trainPullRequest(10, 'deploy-train-to-main/prs-1-2')]);
    github.hasFailedRequiredCheck.mockResolvedValue(false);
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(github.listMergedPullRequests).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('No open deploy train to main has failed, nothing to decouple');
});

it.each([
    ['baseBranch', '', 'Base branch cannot be blank'],
    ['pullRequestTitle', '', 'Pull request title cannot be blank'],
    ['decoupleFactor', 1, 'Decouple factor must be an integer of at least 2'],
    ['decoupleFactor', 2.5, 'Decouple factor must be an integer of at least 2'],
    ['decoupleFactor', NaN, 'Decouple factor must be an integer of at least 2'],
])('rejects %s %p', (name, value, message) => {
    expect(() => new DecoupleDeployTrain({ ...options, log, [name]: value })).toThrow(message);
});

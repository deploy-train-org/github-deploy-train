import { jest } from '@jest/globals';

import DecoupleDeployTrain from '../src/decouple-deploy-train.mjs';
import PullRequest from '../src/pull-request.mjs';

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
    closeTrain: jest.fn(),
    createMergedBranch: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    openPullRequest: jest.fn(),
};

const options = {
    github,
    targetBranch: 'main',
    failedTrainBranch: 'deploy-train-to-main/prs-1-2-3-4-5',
    factor: 2,
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    log = jest.fn();
    github.closeTrain.mockResolvedValue('Train title');
    github.createMergedBranch.mockImplementation(async ({ pullRequests }) => `train-${pullRequests.length}`);
    github.openPullRequest.mockResolvedValue(pullRequest(99));
});

it('splits the PRs found in the merge commits into the factor number of trains', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2, 3, 4, 5].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(github.listMergedPullRequests).toHaveBeenCalledWith({
        baseBranch: 'main',
        headBranch: 'deploy-train-to-main/prs-1-2-3-4-5',
    });
    expect(github.closeTrain).toHaveBeenCalledWith({
        branch: 'deploy-train-to-main/prs-1-2-3-4-5',
        comment: expect.any(String),
    });
    const groups = github.createMergedBranch.mock.calls.map(([call]) => call.pullRequests.map(item => item.getNumber()));
    expect(groups).toEqual([[1, 2, 3], [4, 5]]);
    expect(github.openPullRequest).toHaveBeenCalledWith(expect.objectContaining({ pullRequestTitle: 'Train title' }));
    expect(log).toHaveBeenCalledWith('Decoupling deploy-train-to-main/prs-1-2-3-4-5 into 2 trains');
});

it('never makes more groups than PRs', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2].map(pullRequest));
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, factor: 5, log });

    await decoupleDeployTrain.decouple();

    expect(github.createMergedBranch).not.toHaveBeenCalled();
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('Decoupling deploy-train-to-main/prs-1-2-3-4-5 into 2 trains');
});

it('fails when there are no merged PRs', async () => {
    github.listMergedPullRequests.mockResolvedValue([]);
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await expect(decoupleDeployTrain.decouple())
        .rejects.toThrow('No merged pull requests found on deploy-train-to-main/prs-1-2-3-4-5');
    expect(github.closeTrain).not.toHaveBeenCalled();
});

it('fails when the failed train has no open PR', async () => {
    github.listMergedPullRequests.mockResolvedValue([1, 2].map(pullRequest));
    github.closeTrain.mockResolvedValue(null);
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await expect(decoupleDeployTrain.decouple())
        .rejects.toThrow('No open pull request found for deploy-train-to-main/prs-1-2-3-4-5');
    expect(github.createMergedBranch).not.toHaveBeenCalled();
});

it.each([
    ['targetBranch', '', 'Target branch cannot be blank'],
    ['failedTrainBranch', '', 'Failed train branch cannot be blank'],
    ['factor', 1, 'Factor must be an integer of at least 2'],
    ['factor', 2.5, 'Factor must be an integer of at least 2'],
    ['factor', NaN, 'Factor must be an integer of at least 2'],
])('rejects %s %p', (name, value, message) => {
    expect(() => new DecoupleDeployTrain({ ...options, log, [name]: value })).toThrow(message);
});

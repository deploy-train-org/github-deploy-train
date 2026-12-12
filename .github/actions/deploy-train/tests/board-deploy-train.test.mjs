import { jest } from '@jest/globals';

import BoardDeployTrain from '../src/board-deploy-train.mjs';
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
    createMergedBranch: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    openPullRequest: jest.fn(),
};

const options = {
    github,
    targetBranch: 'main',
    pullRequestTitle: 'Train',
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    log = jest.fn();
});

it('enables auto merge directly for a single PR', async () => {
    const boardDeployTrain = new BoardDeployTrain({ ...options, log });

    const result = await boardDeployTrain.board([pullRequest(1)]);

    expect(result).toEqual({ pullRequestUrl: 'https://example.com/1' });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-1');
    expect(github.createMergedBranch).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('No train needed for #1');
});

it('creates the train branch and PR for several PRs', async () => {
    const pullRequests = [pullRequest(1), pullRequest(2), pullRequest(3)];
    github.createMergedBranch.mockResolvedValue('train-branch');
    github.openPullRequest.mockResolvedValue(pullRequest(99));

    const boardDeployTrain = new BoardDeployTrain({ ...options, log });

    const result = await boardDeployTrain.board(pullRequests);

    expect(result).toEqual({
        branch: 'train-branch',
        pullRequestUrl: 'https://example.com/99',
    });
    expect(github.createMergedBranch).toHaveBeenCalledWith({
        targetBranch: 'main',
        pullRequests,
    });
    expect(github.openPullRequest).toHaveBeenCalledWith({
        head: 'train-branch',
        targetBranch: 'main',
        pullRequestTitle: 'Train',
        pullRequestBody: '- #1 Title 1\n- #2 Title 2\n- #3 Title 3',
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-99');
    expect(log).toHaveBeenCalledWith('Branch train-branch created with 3 PRs');
    expect(log).toHaveBeenCalledWith('PR opened: https://example.com/99');
});

it.each([
    ['targetBranch', 'Target branch cannot be blank'],
    ['pullRequestTitle', 'Pull request title cannot be blank'],
])('rejects a blank %s', (name, message) => {
    expect(() => new BoardDeployTrain({ ...options, log, [name]: '' })).toThrow(message);
});

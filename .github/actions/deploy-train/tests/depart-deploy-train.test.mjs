import { jest } from '@jest/globals';

jest.unstable_mockModule('../src/github.mjs', () => ({
    closeTrain: jest.fn(),
    createMergedBranch: jest.fn(),
    getPullRequests: jest.fn(),
    listEligiblePullRequests: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    openPullRequest: jest.fn(),
}));

const github = await import('../src/github.mjs');
const { default: PullRequest } = await import('../src/pull-request.mjs');
const { default: departDeployTrain } = await import('../src/depart-deploy-train.mjs');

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

const baseOptions = {
    token: 'token',
    label: 'Ready',
    targetBranch: 'main',
    pullRequestTitle: 'Train',
    maxPullRequests: 3,
    maxWaitMinutes: 0,
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    log = jest.fn();
});

afterEach(() => {
    jest.useRealTimers();
});

it('returns early when no PR is eligible', async () => {
    github.listEligiblePullRequests.mockResolvedValue([]);

    const result = await departDeployTrain({ ...baseOptions, log });

    expect(result).toEqual({ pullRequests: [] });
    expect(log).toHaveBeenCalledWith('No eligible PRs');
    expect(github.createMergedBranch).not.toHaveBeenCalled();
});

it('enables auto merge directly for a single PR', async () => {
    const pullRequests = [pullRequest(1)];
    github.listEligiblePullRequests.mockResolvedValue(pullRequests);

    const result = await departDeployTrain({ ...baseOptions, log });

    expect(result).toEqual({
        pullRequests,
        branch: undefined,
        pullRequestUrl: 'https://example.com/1',
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith({
        token: 'token',
        pullRequestNodeId: 'node-1',
    });
    expect(log).toHaveBeenCalledWith('#1 Title 1 (branch-1) https://example.com/1');
    expect(log).toHaveBeenCalledWith('Departing, max-wait-minutes (0) elapsed');
    expect(log).toHaveBeenCalledWith('No train needed for #1');
});

it('creates the train branch and PR for several PRs when the maximum is reached', async () => {
    const pullRequests = [pullRequest(1), pullRequest(2), pullRequest(3)];
    github.listEligiblePullRequests.mockResolvedValue(pullRequests);
    github.createMergedBranch.mockResolvedValue('train-branch');
    github.openPullRequest.mockResolvedValue({
        ...pullRequest(99),
        getNodeId: () => 'train-node',
        getUrl: () => 'https://example.com/train',
    });

    const result = await departDeployTrain({ ...baseOptions, log });

    expect(result).toEqual({
        pullRequests,
        branch: 'train-branch',
        pullRequestUrl: 'https://example.com/train',
    });
    expect(github.createMergedBranch).toHaveBeenCalledWith({
        token: 'token',
        base: 'main',
        pullRequests,
    });
    expect(github.openPullRequest).toHaveBeenCalledWith({
        token: 'token',
        head: 'train-branch',
        base: 'main',
        pullRequestTitle: 'Train',
        pullRequestBody: '- #1 Title 1\n- #2 Title 2\n- #3 Title 3',
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith({
        token: 'token',
        pullRequestNodeId: 'train-node',
    });
    expect(log).toHaveBeenCalledWith('Departing, max-pull-requests (3) reached');
    expect(log).toHaveBeenCalledWith('Branch train-branch created with 3 PRs');
    expect(log).toHaveBeenCalledWith('PR opened: https://example.com/train');
});

it('waits and polls again until the maximum is reached', async () => {
    jest.useFakeTimers();
    github.listEligiblePullRequests
        .mockResolvedValueOnce([pullRequest(1), pullRequest(2)])
        .mockResolvedValueOnce([pullRequest(1), pullRequest(2), pullRequest(3)]);
    github.createMergedBranch.mockResolvedValue('train-branch');
    github.openPullRequest.mockResolvedValue({ getNodeId: () => 'train-node', getUrl: () => 'url' });

    const promise = departDeployTrain({ ...baseOptions, maxWaitMinutes: 5, log });
    await jest.advanceTimersByTimeAsync(30 * 1000);
    await promise;

    expect(github.listEligiblePullRequests).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('Departing, max-pull-requests (3) reached');
});

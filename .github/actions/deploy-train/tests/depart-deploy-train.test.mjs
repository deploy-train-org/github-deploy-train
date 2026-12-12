import { jest } from '@jest/globals';

const { default: PullRequest } = await import('../src/pull-request.mjs');
const { default: DepartDeployTrain } = await import('../src/depart-deploy-train.mjs');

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
    listEligiblePullRequests: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    openPullRequest: jest.fn(),
};

const baseOptions = {
    github,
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

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({ pullRequests: [] });
    expect(log).toHaveBeenCalledWith('No eligible PRs');
    expect(github.createMergedBranch).not.toHaveBeenCalled();
});

it('enables auto merge directly for a single PR', async () => {
    const pullRequests = [pullRequest(1)];
    github.listEligiblePullRequests.mockResolvedValue(pullRequests);

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({
        pullRequests,
        branch: undefined,
        pullRequestUrl: 'https://example.com/1',
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith({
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

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({
        pullRequests,
        branch: 'train-branch',
        pullRequestUrl: 'https://example.com/train',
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
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith({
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

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, maxWaitMinutes: 5, log });

    const promise = departDeployTrain.depart();
    await jest.advanceTimersByTimeAsync(30 * 1000);
    await promise;

    expect(github.listEligiblePullRequests).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('Departing, max-pull-requests (3) reached');
});

describe('validation', () => {
    it.each([
        ['label', '', 'Label cannot be blank'],
        ['targetBranch', '', 'Target branch cannot be blank'],
        ['pullRequestTitle', '', 'Pull request title cannot be blank'],
        ['maxPullRequests', 0, 'Max pull requests must be a positive integer'],
        ['maxPullRequests', 1.5, 'Max pull requests must be a positive integer'],
        ['maxWaitMinutes', -1, 'Max wait minutes must be zero or more'],
        ['maxWaitMinutes', NaN, 'Max wait minutes must be zero or more'],
    ])('rejects %s %p', (name, value, message) => {
        expect(() => new DepartDeployTrain({ ...baseOptions, log, [name]: value }))
            .toThrow(message);
    });
});

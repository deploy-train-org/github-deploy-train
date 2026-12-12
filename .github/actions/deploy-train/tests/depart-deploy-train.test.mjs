import { jest } from '@jest/globals';

const { default: PullRequest } = await import('../src/pull-request.mjs');
const { default: DepartDeployTrain } = await import('../src/depart-deploy-train.mjs');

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
    createMergedBranch: jest.fn(),
    searchPullRequests: jest.fn(),
    findPullRequestsByNumbers: jest.fn(),
    enableAutoMergePullRequest: jest.fn(),
    openPullRequest: jest.fn(),
    addLabelToPullRequest: jest.fn(),
    removeLabelFromPullRequest: jest.fn(),
};

const baseOptions = {
    github,
    label: 'Ready',
    baseBranch: 'main',
    pullRequestTitle: 'Train',
    maxPullRequests: 3,
    maxWaitMinutes: 0,
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    github.createMergedBranch.mockImplementation(async ({ pullRequests }) => ({
        mergedPullRequests: pullRequests,
        conflictingPullRequests: [],
    }));
    log = jest.fn();
});

afterEach(() => {
    jest.useRealTimers();
});

it('returns early when no PR is eligible', async () => {
    github.searchPullRequests.mockResolvedValue([]);

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({ pullRequests: [] });
    expect(log).toHaveBeenCalledWith('No eligible PRs');
    expect(github.createMergedBranch).not.toHaveBeenCalled();
});

it('enables auto merge directly for a single PR', async () => {
    const pullRequests = [pullRequest(1)];
    github.searchPullRequests.mockResolvedValue(pullRequests);

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({
        pullRequests,
        pullRequestUrl: 'https://example.com/1',
    });
    expect(github.enableAutoMergePullRequest).toHaveBeenCalledWith('node-1');
    expect(log).toHaveBeenCalledWith('#1 Title 1 (branch-1) https://example.com/1');
    expect(log).toHaveBeenCalledWith('Departing, max-wait-minutes (0) elapsed');
    expect(log).toHaveBeenCalledWith('No train needed for #1');
});

it('waits and polls again until the maximum is reached', async () => {
    jest.useFakeTimers();
    github.searchPullRequests
        .mockResolvedValueOnce([pullRequest(1), pullRequest(2)])
        .mockResolvedValueOnce([pullRequest(1), pullRequest(2), pullRequest(3)]);
    github.openPullRequest.mockResolvedValue({ getNodeId: () => 'train-node', getUrl: () => 'url' });

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, maxWaitMinutes: 5, log });

    const promise = departDeployTrain.depart();
    await jest.advanceTimersByTimeAsync(30 * 1000);
    await promise;

    expect(github.searchPullRequests).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('Departing, max-pull-requests (3) reached');
});

it('searches with the criteria of an eligible PR', async () => {
    github.searchPullRequests.mockResolvedValue([]);
    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    await departDeployTrain.depart();

    expect(github.searchPullRequests).toHaveBeenCalledWith({
        baseBranch: 'main',
        label: 'Ready',
        excludedLabel: 'On Deploy Train',
        reviewRequired: false,
        changesRequested: false,
        queued: false,
    });
});

it('keeps only the PRs that can board, up to the maximum', async () => {
    github.searchPullRequests.mockResolvedValue([
        pullRequest(1),
        pullRequest(2, { mergeable: false }),
        pullRequest(3, { mergeable: false }),
        pullRequest(4, { hasAutoMerge: true }),
        pullRequest(5),
        pullRequest(6),
        pullRequest(7),
        pullRequest(8),
    ]);
    github.openPullRequest.mockResolvedValue(pullRequest(99));
    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result.pullRequests.map(item => item.getNumber())).toEqual([1, 5, 6]);
});

it('fetches a PR again while GitHub has not computed whether it can be merged', async () => {
    jest.useFakeTimers();
    github.searchPullRequests.mockResolvedValue([pullRequest(1), pullRequest(2, { mergeable: null })]);
    github.findPullRequestsByNumbers
        .mockResolvedValueOnce([pullRequest(2, { mergeable: null })])
        .mockResolvedValueOnce([pullRequest(2)]);
    github.openPullRequest.mockResolvedValue(pullRequest(99));
    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const promise = departDeployTrain.depart();
    await jest.advanceTimersByTimeAsync(10 * 1000);
    const result = await promise;

    expect(github.findPullRequestsByNumbers).toHaveBeenCalledTimes(2);
    expect(github.findPullRequestsByNumbers).toHaveBeenCalledWith([2]);
    expect(result.pullRequests.map(item => item.getNumber())).toEqual([1, 2]);
});

it('leaves out a PR whose mergeability stays unknown after the attempts', async () => {
    jest.useFakeTimers();
    github.searchPullRequests.mockResolvedValue([pullRequest(1), pullRequest(2, { mergeable: null })]);
    github.findPullRequestsByNumbers.mockResolvedValue([pullRequest(2, { mergeable: null })]);
    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const promise = departDeployTrain.depart();
    await jest.advanceTimersByTimeAsync(5 * 5 * 1000);
    const result = await promise;

    expect(github.findPullRequestsByNumbers).toHaveBeenCalledTimes(5);
    expect(result.pullRequests.map(item => item.getNumber())).toEqual([1]);
});

describe('validation', () => {
    it.each([
        ['label', '', 'Label cannot be blank'],
        ['baseBranch', '', 'Base branch cannot be blank'],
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

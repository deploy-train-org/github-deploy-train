import { jest } from '@jest/globals';

const { default: PullRequest } = await import('../../../src/pull-request.mjs');
const { default: DepartDeployTrain } = await import('../../../src/modes/depart/depart-deploy-train.mjs');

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
    searchPullRequests: jest.fn(),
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
    github.getBranchSha.mockResolvedValue('base-sha');
    github.mergeCommitIntoBranch.mockResolvedValue({
        merged: true,
        conflicts: false,
        error: null,
    });
    log = jest.fn();
});

afterEach(() => {
    jest.useRealTimers();
});

it('returns early when no PR is eligible', async () => {
    github.searchPullRequests.mockResolvedValue([]);

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({
        pullRequests: [],
        failedPullRequests: [],
    });
    expect(log).toHaveBeenCalledWith('No eligible PRs');
    expect(github.createBranch).not.toHaveBeenCalled();
});

it('enables auto merge directly for a single PR', async () => {
    const pullRequests = [pullRequest(1)];
    github.searchPullRequests.mockResolvedValue(pullRequests);

    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result).toEqual({
        pullRequests,
        pullRequestUrl: 'https://example.com/1',
        failedPullRequests: [],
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
    github.openPullRequest.mockResolvedValue(pullRequest(99));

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

it('boards the oldest PRs first when more are eligible than the maximum', async () => {
    github.searchPullRequests.mockResolvedValue([8, 7, 6, 5, 4, 3, 2, 1].map(number => pullRequest(number)));
    github.openPullRequest.mockResolvedValue(pullRequest(99));
    const departDeployTrain = new DepartDeployTrain({ ...baseOptions, log });

    const result = await departDeployTrain.depart();

    expect(result.pullRequests.map(item => item.getNumber())).toEqual([1, 2, 3]);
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

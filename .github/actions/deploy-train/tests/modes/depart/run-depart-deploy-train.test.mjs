import { jest } from '@jest/globals';

import PullRequest from '../../../src/pull-request.mjs';

const core = {
    getInput: jest.fn(),
    setOutput: jest.fn(),
    setFailed: jest.fn(),
    info: jest.fn(),
};
const depart = jest.fn();
const DepartDeployTrain = jest.fn();
const GitHub = jest.fn(function (options) {
    this.options = options;
});

jest.unstable_mockModule('@actions/core', () => core);
jest.unstable_mockModule('../../../src/github.mjs', () => ({ default: GitHub }));
jest.unstable_mockModule('../../../src/modes/depart/depart-deploy-train.mjs', () => ({ default: DepartDeployTrain }));

const { default: runDepartDeployTrain } = await import('../../../src/modes/depart/run-depart-deploy-train.mjs');

const inputs = {
    token: 'token',
    label: 'Ready',
    'pull-request-title': 'Train',
    'base-branch': 'main',
    'max-pull-requests': '5',
    'max-wait-minutes': '2',
};

beforeEach(() => {
    jest.resetAllMocks();
    core.getInput.mockImplementation(name => inputs[name]);
    DepartDeployTrain.mockImplementation(function () {
        this.depart = depart;
    });
});

const fields = {
    nodeId: 'node-1',
    number: 1,
    title: 'Title',
    url: 'https://example.com/1',
    sha: 'sha-1',
    branch: 'branch-1',
    mergeable: true,
    hasAutoMerge: false,
};

it('departs and sets every output', async () => {
    const pullRequests = [new PullRequest(fields)];
    depart.mockResolvedValue({
        pullRequests,
        branch: 'train-branch',
        pullRequestUrl: 'https://example.com/train',
        failedPullRequests: [],
    });

    await runDepartDeployTrain();

    expect(GitHub).toHaveBeenCalledWith('token');
    expect(DepartDeployTrain).toHaveBeenCalledWith({
        github: expect.any(GitHub),
        label: 'Ready',
        pullRequestTitle: 'Train',
        baseBranch: 'main',
        maxPullRequests: 5,
        maxWaitMinutes: 2,
        log: core.info,
    });
    expect(core.setOutput).toHaveBeenCalledWith('pull-requests', JSON.stringify([fields]));
    expect(core.setOutput).toHaveBeenCalledWith('branch', 'train-branch');
    expect(core.setOutput).toHaveBeenCalledWith('pull-request-url', 'https://example.com/train');
});

it('skips the optional outputs when they are missing', async () => {
    depart.mockResolvedValue({
        pullRequests: [],
        failedPullRequests: [],
    });

    await runDepartDeployTrain();

    expect(core.setOutput).toHaveBeenCalledTimes(1);
    expect(core.setOutput).toHaveBeenCalledWith('pull-requests', '[]');
});

it('fails the job when no PR could be merged', async () => {
    depart.mockResolvedValue({
        pullRequests: [],
        failedPullRequests: [new PullRequest(fields)],
    });

    await runDepartDeployTrain();

    expect(core.setFailed).toHaveBeenCalledWith('No PR could be merged, 1 failed');
});

it('does not fail the job when a PR boarded despite a failure', async () => {
    depart.mockResolvedValue({
        pullRequests: [],
        pullRequestUrl: 'https://example.com/train',
        failedPullRequests: [new PullRequest(fields)],
    });

    await runDepartDeployTrain();

    expect(core.setFailed).not.toHaveBeenCalled();
});

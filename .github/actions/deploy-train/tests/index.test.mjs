import { jest } from '@jest/globals';

import PullRequest from '../src/pull-request.mjs';

const core = {
    getInput: jest.fn(),
    setOutput: jest.fn(),
    setFailed: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
};
const depart = jest.fn();
const DepartDeployTrain = jest.fn();
const decouple = jest.fn();
const DecoupleDeployTrain = jest.fn();
const recall = jest.fn();
const RecallDeployTrain = jest.fn();
const clear = jest.fn();
const ClearDeployTrainLabels = jest.fn();
const GitHub = jest.fn(function (options) {
    this.options = options;
});

jest.unstable_mockModule('@actions/core', () => core);
jest.unstable_mockModule('../src/github.mjs', () => ({ default: GitHub }));
jest.unstable_mockModule('../src/depart/depart-deploy-train.mjs', () => ({ default: DepartDeployTrain }));
jest.unstable_mockModule('../src/decouple/decouple-deploy-train.mjs', () => ({ default: DecoupleDeployTrain }));
jest.unstable_mockModule('../src/recall/recall-deploy-train.mjs', () => ({ default: RecallDeployTrain }));
jest.unstable_mockModule('../src/clear/clear-deploy-train-labels.mjs', () => ({ default: ClearDeployTrainLabels }));

const inputs = {
    mode: 'depart',
    token: 'token',
    label: 'Ready',
    'pull-request-title': 'Train',
    'base-branch': 'main',
    'max-pull-requests': '5',
    'max-wait-minutes': '2',
    'failed-train-branch': 'failed',
    'decouple-factor': '3',
    'pull-request-number': '42',
};

let importCount = 0;

function runAction() {
    importCount += 1;

    return import(`../src/index.mjs?run=${importCount}`);
}

beforeEach(() => {
    jest.resetAllMocks();
    core.getInput.mockImplementation(name => inputs[name]);
    RecallDeployTrain.mockImplementation(function () {
        this.recall = recall;
    });
    ClearDeployTrainLabels.mockImplementation(function () {
        this.clear = clear;
    });
    DecoupleDeployTrain.mockImplementation(function () {
        this.decouple = decouple;
    });
    DepartDeployTrain.mockImplementation(function () {
        this.depart = depart;
    });
});

it('departs and sets every output', async () => {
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
    const pullRequests = [new PullRequest(fields)];
    depart.mockResolvedValue({
        pullRequests,
        branch: 'train-branch',
        pullRequestUrl: 'https://example.com/train',
    });

    await runAction();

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
    expect(core.getInput).toHaveBeenCalledWith('token', { required: true });
    expect(core.setOutput).toHaveBeenCalledWith('pull-requests', JSON.stringify([fields]));
    expect(core.setOutput).toHaveBeenCalledWith('branch', 'train-branch');
    expect(core.setOutput).toHaveBeenCalledWith('pull-request-url', 'https://example.com/train');
});

it('skips the optional outputs when they are missing', async () => {
    depart.mockResolvedValue({ pullRequests: [] });

    await runAction();

    expect(core.setOutput).toHaveBeenCalledTimes(1);
    expect(core.setOutput).toHaveBeenCalledWith('pull-requests', '[]');
});

it('decouples a failed train', async () => {
    inputs.mode = 'decouple';

    await runAction();

    expect(DecoupleDeployTrain).toHaveBeenCalledWith({
        github: expect.any(GitHub),
        baseBranch: 'main',
        failedTrainBranch: 'failed',
        pullRequestTitle: 'Train',
        decoupleFactor: 3,
        log: core.info,
    });
    expect(decouple).toHaveBeenCalledTimes(1);
});

it('recalls the trains that conflict', async () => {
    inputs.mode = 'recall';

    await runAction();

    expect(RecallDeployTrain).toHaveBeenCalledWith({
        github: expect.any(GitHub),
        baseBranch: 'main',
        log: core.info,
    });
    expect(recall).toHaveBeenCalledTimes(1);
});

it('clears the deploy train labels of a PR', async () => {
    inputs.mode = 'clear';

    await runAction();

    expect(ClearDeployTrainLabels).toHaveBeenCalledWith({
        github: expect.any(GitHub),
        log: core.info,
    });
    expect(clear).toHaveBeenCalledWith(42);
});

it('fails on an unknown mode', async () => {
    inputs.mode = 'other';

    await runAction();

    expect(core.error).toHaveBeenCalledWith(expect.stringContaining('Error: Unknown mode other'));
    expect(core.setFailed).toHaveBeenCalledWith('Unknown mode other, expected depart, decouple, recall or clear');
});

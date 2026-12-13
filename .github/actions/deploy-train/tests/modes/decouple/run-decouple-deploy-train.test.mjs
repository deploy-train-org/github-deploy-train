import { jest } from '@jest/globals';

const core = {
    getInput: jest.fn(),
    setOutput: jest.fn(),
    info: jest.fn(),
};
const decouple = jest.fn();
const DecoupleDeployTrain = jest.fn();
const GitHub = jest.fn(function (options) {
    this.options = options;
});

jest.unstable_mockModule('@actions/core', () => core);
jest.unstable_mockModule('../../../src/github.mjs', () => ({ default: GitHub }));
jest.unstable_mockModule('../../../src/modes/decouple/decouple-deploy-train.mjs', () => ({ default: DecoupleDeployTrain }));

const { default: runDecoupleDeployTrain } = await import('../../../src/modes/decouple/run-decouple-deploy-train.mjs');

const inputs = {
    token: 'token',
    'base-branch': 'main',
    'failed-train-branch': 'failed',
    'pull-request-title': 'Train',
    'decouple-factor': '3',
};

beforeEach(() => {
    jest.resetAllMocks();
    core.getInput.mockImplementation(name => inputs[name]);
    DecoupleDeployTrain.mockImplementation(function () {
        this.decouple = decouple;
    });
});

it('decouples a failed train', async () => {
    await runDecoupleDeployTrain();

    expect(GitHub).toHaveBeenCalledWith('token');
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

it('passes no failed train branch when the input is blank', async () => {
    core.getInput.mockImplementation(name => inputs[name] === inputs['failed-train-branch'] ? '' : inputs[name]);

    await runDecoupleDeployTrain();

    expect(DecoupleDeployTrain).toHaveBeenCalledWith(expect.objectContaining({
        failedTrainBranch: null,
    }));
});

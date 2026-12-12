import { jest } from '@jest/globals';

const core = {
    getInput: jest.fn(),
    setOutput: jest.fn(),
    info: jest.fn(),
};
const recall = jest.fn();
const RecallDeployTrain = jest.fn();
const GitHub = jest.fn(function (options) {
    this.options = options;
});

jest.unstable_mockModule('@actions/core', () => core);
jest.unstable_mockModule('../../../src/github.mjs', () => ({ default: GitHub }));
jest.unstable_mockModule('../../../src/modes/recall/recall-deploy-train.mjs', () => ({ default: RecallDeployTrain }));

const { default: runRecallDeployTrain } = await import('../../../src/modes/recall/run-recall-deploy-train.mjs');

const inputs = {
    token: 'token',
    'base-branch': 'main',
};

beforeEach(() => {
    jest.resetAllMocks();
    core.getInput.mockImplementation(name => inputs[name]);
    RecallDeployTrain.mockImplementation(function () {
        this.recall = recall;
    });
});

it('recalls the trains that conflict', async () => {
    await runRecallDeployTrain();

    expect(RecallDeployTrain).toHaveBeenCalledWith({
        github: expect.any(GitHub),
        baseBranch: 'main',
        log: core.info,
    });
    expect(recall).toHaveBeenCalledTimes(1);
});

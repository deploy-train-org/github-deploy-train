import { jest } from '@jest/globals';

const core = {
    getInput: jest.fn(),
    setOutput: jest.fn(),
    info: jest.fn(),
};
const clearLabels = jest.fn();
const ClearDeployTrainLabels = jest.fn();
const GitHub = jest.fn(function (options) {
    this.options = options;
});

jest.unstable_mockModule('@actions/core', () => core);
jest.unstable_mockModule('../../../src/github.mjs', () => ({ default: GitHub }));
jest.unstable_mockModule('../../../src/modes/clear/clear-deploy-train-labels.mjs', () => ({ default: ClearDeployTrainLabels }));

const { default: runClearDeployTrainLabels } = await import('../../../src/modes/clear/run-clear-deploy-train-labels.mjs');

const inputs = {
    token: 'token',
    'base-branch': 'main',
};

beforeEach(() => {
    jest.resetAllMocks();
    core.getInput.mockImplementation(name => inputs[name]);
    ClearDeployTrainLabels.mockImplementation(function () {
        this.clearLabels = clearLabels;
    });
});

it('clears the deploy train labels of the closed PRs', async () => {
    await runClearDeployTrainLabels();

    expect(ClearDeployTrainLabels).toHaveBeenCalledWith({
        github: expect.any(GitHub),
        baseBranch: 'main',
        log: core.info,
    });
    expect(clearLabels).toHaveBeenCalledTimes(1);
});

import { jest } from '@jest/globals';

const core = {
    getInput: jest.fn(),
    setFailed: jest.fn(),
    error: jest.fn(),
};
const runDepartDeployTrain = jest.fn();
const runDecoupleDeployTrain = jest.fn();
const runRecallDeployTrain = jest.fn();
const runClearDeployTrainLabels = jest.fn();

jest.unstable_mockModule('@actions/core', () => core);
jest.unstable_mockModule('../src/modes/depart/run-depart-deploy-train.mjs', () => ({ default: runDepartDeployTrain }));
jest.unstable_mockModule('../src/modes/decouple/run-decouple-deploy-train.mjs', () => ({ default: runDecoupleDeployTrain }));
jest.unstable_mockModule('../src/modes/recall/run-recall-deploy-train.mjs', () => ({ default: runRecallDeployTrain }));
jest.unstable_mockModule('../src/modes/clear/run-clear-deploy-train-labels.mjs', () => ({ default: runClearDeployTrainLabels }));

let importCount = 0;

function runAction(mode) {
    core.getInput.mockReturnValue(mode);
    importCount += 1;

    return import(`../src/index.mjs?run=${importCount}`);
}

beforeEach(() => {
    jest.resetAllMocks();
});

it.each([
    ['depart', runDepartDeployTrain],
    ['decouple', runDecoupleDeployTrain],
    ['recall', runRecallDeployTrain],
    ['clear-labels', runClearDeployTrainLabels],
])('runs the %s mode', async (mode, runMode) => {
    await runAction(mode);

    expect(core.getInput).toHaveBeenCalledWith('mode', { required: true });
    expect(runMode).toHaveBeenCalledTimes(1);
    expect(core.setFailed).not.toHaveBeenCalled();
});

it('fails on an unknown mode', async () => {
    await runAction('other');

    expect(core.error).toHaveBeenCalledWith(expect.stringContaining('Error: Unknown mode other'));
    expect(core.setFailed).toHaveBeenCalledWith('Unknown mode other, expected depart, decouple, recall or clear-labels');
});

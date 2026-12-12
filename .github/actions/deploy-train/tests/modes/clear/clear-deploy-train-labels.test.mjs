import { jest } from '@jest/globals';

const { default: ClearDeployTrainLabels } = await import('../../../src/modes/clear/clear-deploy-train-labels.mjs');

const github = {
    removeLabelFromPullRequest: jest.fn(),
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    log = jest.fn();
});

it('removes the ready label and the boarded label', async () => {
    const clearDeployTrainLabels = new ClearDeployTrainLabels({ github, log });

    await clearDeployTrainLabels.clearLabels(7);

    expect(github.removeLabelFromPullRequest.mock.calls).toEqual([
        [{ number: 7, label: 'Ready To Deploy Train' }],
        [{ number: 7, label: 'On Deploy Train' }],
    ]);
    expect(log).toHaveBeenCalledWith('Cleared the deploy train labels of #7');
});

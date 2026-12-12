import { jest } from '@jest/globals';

import DecoupleDeployTrain from '../src/decouple-deploy-train.mjs';

const options = {
    github: {},
    targetBranch: 'main',
    failedTrainBranch: 'train',
};

it('logs that it is not implemented yet', async () => {
    const log = jest.fn();
    const decoupleDeployTrain = new DecoupleDeployTrain({ ...options, log });

    await decoupleDeployTrain.decouple();

    expect(log).toHaveBeenCalledWith('Not implemented yet');
});

it.each([
    ['targetBranch', 'Target branch cannot be blank'],
    ['failedTrainBranch', 'Failed train branch cannot be blank'],
])('rejects a blank %s', (name, message) => {
    expect(() => new DecoupleDeployTrain({ ...options, log: jest.fn(), [name]: '' }))
        .toThrow(message);
});

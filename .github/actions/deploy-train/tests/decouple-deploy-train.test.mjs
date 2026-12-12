import { jest } from '@jest/globals';

import decoupleDeployTrain from '../src/decouple-deploy-train.mjs';

it('logs that it is not implemented yet', async () => {
    const log = jest.fn();

    await decoupleDeployTrain({
        token: 'token',
        targetBranch: 'main',
        failedTrainBranch: 'train',
        log,
    });

    expect(log).toHaveBeenCalledWith('Not implemented yet');
});

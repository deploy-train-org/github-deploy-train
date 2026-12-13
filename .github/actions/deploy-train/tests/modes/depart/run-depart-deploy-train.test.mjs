import { jest } from '@jest/globals';

const core = {
    getInput: jest.fn(),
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
    'depart-pull-request-title': 'Train',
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

it('departs', async () => {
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
    expect(depart).toHaveBeenCalledTimes(1);
});

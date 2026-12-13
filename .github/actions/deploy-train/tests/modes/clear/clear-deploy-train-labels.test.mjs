import { jest } from '@jest/globals';

const { default: ClearDeployTrainLabels } = await import('../../../src/modes/clear/clear-deploy-train-labels.mjs');

const github = {
    listClosedPullRequestNumbers: jest.fn(),
    removeLabelFromPullRequest: jest.fn(),
};

let log;

beforeEach(() => {
    jest.resetAllMocks();
    log = jest.fn();
});

it('removes each label from the closed PRs that still have it', async () => {
    github.listClosedPullRequestNumbers.mockImplementation(async ({ label }) => {
        if (label === 'Ready To Deploy Train') {
            return [7];
        }

        return [7, 8];
    });
    const clearDeployTrainLabels = new ClearDeployTrainLabels({
        github,
        baseBranch: 'main',
        log,
    });

    await clearDeployTrainLabels.clearLabels();

    expect(github.listClosedPullRequestNumbers).toHaveBeenCalledWith({
        baseBranch: 'main',
        label: 'On Deploy Train',
    });
    expect(github.removeLabelFromPullRequest.mock.calls).toEqual([
        [{ number: 7, label: 'Ready To Deploy Train' }],
        [{ number: 7, label: 'On Deploy Train' }],
        [{ number: 8, label: 'On Deploy Train' }],
    ]);
    expect(log).toHaveBeenCalledWith('Cleared On Deploy Train from #8');
});

it('does nothing when no closed PR has a label', async () => {
    github.listClosedPullRequestNumbers.mockResolvedValue([]);
    const clearDeployTrainLabels = new ClearDeployTrainLabels({
        github,
        baseBranch: 'main',
        log,
    });

    await clearDeployTrainLabels.clearLabels();

    expect(github.removeLabelFromPullRequest).not.toHaveBeenCalled();
});

it('rejects a blank base branch', () => {
    expect(() => new ClearDeployTrainLabels({
        github,
        baseBranch: '',
        log,
    })).toThrow('Base branch cannot be blank');
});

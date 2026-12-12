import DeployTrainBranch from '../src/deploy-train-branch.mjs';

it('names the branch after the base branch and the sorted pull request numbers', () => {
    const branch = new DeployTrainBranch({ baseBranch: 'main', pullRequestNumbers: [7, 3, 12] });

    expect(branch.getName()).toBe('deploy-train-to-main/prs-3-7-12');
});

it('does not change the given pull request numbers', () => {
    const pullRequestNumbers = [7, 3];

    new DeployTrainBranch({ baseBranch: 'main', pullRequestNumbers });

    expect(pullRequestNumbers).toEqual([7, 3]);
});

it.each(['', null])('rejects base branch %p', baseBranch => {
    expect(() => new DeployTrainBranch({ baseBranch, pullRequestNumbers: [1] }))
        .toThrow('Base branch cannot be blank');
});

it.each([[], null, 'abc'])('rejects pull request numbers %p', pullRequestNumbers => {
    expect(() => new DeployTrainBranch({ baseBranch: 'main', pullRequestNumbers }))
        .toThrow('Pull request numbers cannot be empty');
});

it.each([[[0]], [[-1]], [[1.5]], [['1']]])('rejects pull request numbers %p', pullRequestNumbers => {
    expect(() => new DeployTrainBranch({ baseBranch: 'main', pullRequestNumbers }))
        .toThrow('Pull request numbers must be positive integers');
});

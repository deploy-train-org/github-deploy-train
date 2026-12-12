import DeployTrainBranch from '../src/deploy-train-branch.mjs';

it('names the branch after the target branch and the sorted pull request numbers', () => {
    const branch = new DeployTrainBranch({ targetBranch: 'main', pullRequestNumbers: [7, 3, 12] });

    expect(branch.getName()).toBe('deploy-train-to-main/prs-3-7-12');
});

it('does not change the given pull request numbers', () => {
    const pullRequestNumbers = [7, 3];

    new DeployTrainBranch({ targetBranch: 'main', pullRequestNumbers });

    expect(pullRequestNumbers).toEqual([7, 3]);
});

it.each(['', undefined])('rejects target branch %p', targetBranch => {
    expect(() => new DeployTrainBranch({ targetBranch, pullRequestNumbers: [1] }))
        .toThrow('Target branch cannot be blank');
});

it.each([[], undefined, 'abc'])('rejects pull request numbers %p', pullRequestNumbers => {
    expect(() => new DeployTrainBranch({ targetBranch: 'main', pullRequestNumbers }))
        .toThrow('Pull request numbers cannot be empty');
});

it.each([[[0]], [[-1]], [[1.5]], [['1']]])('rejects pull request numbers %p', pullRequestNumbers => {
    expect(() => new DeployTrainBranch({ targetBranch: 'main', pullRequestNumbers }))
        .toThrow('Pull request numbers must be positive integers');
});

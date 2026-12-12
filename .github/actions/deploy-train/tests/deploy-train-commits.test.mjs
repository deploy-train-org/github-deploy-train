import Commit from '../src/commit.mjs';
import DeployTrainCommits from '../src/deploy-train-commits.mjs';

function commit(sha, parents) {
    return new Commit({ sha, parentShas: parents });
}

it('follows the first parents and reads the second parent of each merge', () => {
    const deployTrainCommits = new DeployTrainCommits([
            commit('head-1', ['base']),
            commit('merge-1', ['base', 'head-1']),
            commit('head-2', ['base']),
            commit('merge-2', ['merge-1', 'head-2']),
        ]);

    expect(deployTrainCommits.getPullRequestHeadShas()).toEqual(['head-1', 'head-2']);
});

it('does not depend on the order of the commits', () => {
    const deployTrainCommits = new DeployTrainCommits([
            commit('merge-2', ['merge-1', 'head-2']),
            commit('head-1', ['base']),
            commit('head-2', ['base']),
            commit('merge-1', ['base', 'head-1']),
        ]);

    expect(deployTrainCommits.getPullRequestHeadShas()).toEqual(['head-1', 'head-2']);
});

it('skips merges made inside the PRs', () => {
    const deployTrainCommits = new DeployTrainCommits([
            commit('inside', ['head-1-old', 'other']),
            commit('head-1-old', ['base']),
            commit('other', ['base']),
            commit('merge-1', ['base', 'inside']),
        ]);

    expect(deployTrainCommits.getPullRequestHeadShas()).toEqual(['inside']);
});

it('reads every merged parent of an octopus merge in order', () => {
    const deployTrainCommits = new DeployTrainCommits([
        commit('head-1', ['base']),
        commit('head-2', ['base']),
        commit('head-3', ['base']),
        commit('octopus', ['base', 'head-1', 'head-2', 'head-3']),
        commit('head-4', ['base']),
        commit('merge', ['octopus', 'head-4']),
    ]);

    expect(deployTrainCommits.getPullRequestHeadShas()).toEqual(['head-1', 'head-2', 'head-3', 'head-4']);
});

it('returns nothing when there are no commits', () => {
    const deployTrainCommits = new DeployTrainCommits([]);

    expect(deployTrainCommits.getPullRequestHeadShas()).toEqual([]);
});

it('fails when a commit on the train line has no parents', () => {
    const deployTrainCommits = new DeployTrainCommits([commit('orphan', [])]);

    expect(() => deployTrainCommits.getPullRequestHeadShas()).toThrow('Commit orphan is not a merge commit');
});

it('fails when a commit on the train line has a single parent', () => {
    const deployTrainCommits = new DeployTrainCommits([
        commit('head-1', ['base']),
        commit('plain', ['base']),
        commit('merge-1', ['plain', 'head-1']),
    ]);

    expect(() => deployTrainCommits.getPullRequestHeadShas()).toThrow('Commit plain is not a merge commit');
});

it.each([undefined, null, 'commits'])('rejects commits %p', commits => {
    expect(() => new DeployTrainCommits(commits)).toThrow('Commits must be an array');
});

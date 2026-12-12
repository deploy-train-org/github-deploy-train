import Commit from '../src/commit.mjs';

it('exposes the SHA', () => {
    expect(new Commit({ sha: 'merge' }).getSha()).toBe('merge');
});

it('does not change when the given parents change', () => {
    const base = new Commit({ sha: 'base' });
    const parents = [base, new Commit({ sha: 'head-1' })];
    const commit = new Commit({ sha: 'merge', parents });

    parents.push(new Commit({ sha: 'head-2' }));

    expect(commit.listMergedShas()).toEqual(['head-1']);
});

it('rejects a blank SHA', () => {
    expect(() => new Commit({ sha: '' })).toThrow('SHA cannot be blank');
});

it.each(['first', {}, null, [{}]])('rejects parents %p', parents => {
    expect(() => new Commit({ sha: 'sha', parents })).toThrow('Parents must be commits');
});

describe('listMergedShas', () => {
    function merge(sha, firstParent, mergedShas) {
        return new Commit({
            sha,
            parents: [firstParent, ...mergedShas.map(mergedSha => new Commit({ sha: mergedSha }))],
        });
    }

    const base = new Commit({ sha: 'base' });

    it('lists the merged SHAs from the oldest merge to this commit', () => {
        const first = merge('merge-1', base, ['head-1']);
        const octopus = merge('octopus', first, ['head-2', 'head-3']);
        const last = merge('merge-4', octopus, ['head-4']);

        expect(last.listMergedShas()).toEqual(['head-1', 'head-2', 'head-3', 'head-4']);
    });

    it('lists nothing for a commit without parents', () => {
        expect(new Commit({ sha: 'root' }).listMergedShas()).toEqual([]);
    });

    it('fails when a commit on the line is not a merge commit', () => {
        const plain = new Commit({ sha: 'plain', parents: [base] });
        const last = merge('merge', plain, ['head']);

        expect(() => last.listMergedShas()).toThrow('Commit plain is not a merge commit');
    });
});

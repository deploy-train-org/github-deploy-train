import Commit from '../src/commit.mjs';

it('exposes the SHA and the parents', () => {
    const commit = new Commit({ sha: 'merge', parentShas: ['first', 'second', 'third'] });

    expect(commit.getSha()).toBe('merge');
    expect(commit.getParentShas()).toEqual(['first', 'second', 'third']);
    expect(commit.getFirstParentSha()).toBe('first');
    expect(commit.getMergedParentShas()).toEqual(['second', 'third']);
    expect(commit.isMerge()).toBe(true);
});

it('is not a merge with a single parent', () => {
    const commit = new Commit({ sha: 'plain', parentShas: ['first'] });

    expect(commit.getMergedParentShas()).toEqual([]);
    expect(commit.isMerge()).toBe(false);
});

it('has no first parent when it is a root commit', () => {
    const commit = new Commit({ sha: 'root', parentShas: [] });

    expect(commit.getFirstParentSha()).toBeUndefined();
    expect(commit.isMerge()).toBe(false);
});

it('does not expose the stored parents', () => {
    const parentShas = ['first'];
    const commit = new Commit({ sha: 'plain', parentShas });

    parentShas.push('other');
    commit.getParentShas().push('another');

    expect(commit.getParentShas()).toEqual(['first']);
});

it('rejects a blank SHA', () => {
    expect(() => new Commit({ sha: '', parentShas: [] })).toThrow('SHA cannot be blank');
});

it.each([undefined, 'first'])('rejects parent SHAs %p', parentShas => {
    expect(() => new Commit({ sha: 'sha', parentShas })).toThrow('Parent SHAs must be an array');
});

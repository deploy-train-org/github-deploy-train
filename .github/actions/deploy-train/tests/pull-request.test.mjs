import PullRequest from '../src/pull-request.mjs';

const validFields = {
    nodeId: 'node-1',
    number: 1,
    title: 'Title',
    url: 'https://example.com/1',
    sha: 'sha-1',
    branch: 'branch-1',
    mergeable: true,
    hasAutoMerge: false,
};

it.each([true, false, null])('accepts mergeable %s', mergeable => {
    const pullRequest = new PullRequest({ ...validFields, mergeable });

    expect(pullRequest.getMergeable()).toBe(mergeable);
});

const blankMessages = {
    nodeId: 'Node ID cannot be blank',
    title: 'Title cannot be blank',
    url: 'URL cannot be blank',
    sha: 'SHA cannot be blank',
    branch: 'Branch cannot be blank',
};

it.each(Object.keys(blankMessages))('rejects an empty %s', name => {
    expect(() => new PullRequest({ ...validFields, [name]: '' }))
        .toThrow(blankMessages[name]);
});

it.each(Object.keys(blankMessages))('rejects a missing %s', name => {
    expect(() => new PullRequest({ ...validFields, [name]: null }))
        .toThrow(blankMessages[name]);
});

it.each([0, -1, 1.5, '1', null])('rejects number %s', number => {
    expect(() => new PullRequest({ ...validFields, number }))
        .toThrow('Number must be a positive integer');
});

it.each([
    [true, false, true],
    [true, true, false],
    [false, false, false],
    [null, false, false],
])('is boardable when mergeable is %s and auto merge is %s: %s', (mergeable, hasAutoMerge, boardable) => {
    const pullRequest = new PullRequest({ ...validFields, mergeable, hasAutoMerge });

    expect(pullRequest.isBoardable()).toBe(boardable);
});

it.each([
    [true, true, false],
    [false, true, true],
    [null, false, false],
])('with mergeable %s the mergeability is known %s and the conflict is %s', (mergeable, known, conflict) => {
    const pullRequest = new PullRequest({ ...validFields, mergeable });

    expect(pullRequest.isMergeabilityKnown()).toBe(known);
    expect(pullRequest.hasConflict()).toBe(conflict);
});

it.each(['unknown', 'true', 1])('rejects mergeable %s', mergeable => {
    expect(() => new PullRequest({ ...validFields, mergeable }))
        .toThrow('Mergeable must be true, false or null');
});

it.each(['false', 0, null])('rejects hasAutoMerge %s', hasAutoMerge => {
    expect(() => new PullRequest({ ...validFields, hasAutoMerge }))
        .toThrow('Auto merge must be a boolean');
});

it('exposes every field through its getter', () => {
    const pullRequest = new PullRequest(validFields);

    expect(pullRequest.getNodeId()).toBe('node-1');
    expect(pullRequest.getNumber()).toBe(1);
    expect(pullRequest.getTitle()).toBe('Title');
    expect(pullRequest.getUrl()).toBe('https://example.com/1');
    expect(pullRequest.getSha()).toBe('sha-1');
    expect(pullRequest.getBranch()).toBe('branch-1');
    expect(pullRequest.getMergeable()).toBe(true);
    expect(pullRequest.getHasAutoMerge()).toBe(false);
});

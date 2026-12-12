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

it('keeps every field', () => {
    expect({ ...new PullRequest(validFields) }).toEqual(validFields);
});

it.each([true, false, null])('accepts mergeable %s', mergeable => {
    expect(new PullRequest({ ...validFields, mergeable }).mergeable).toBe(mergeable);
});

it.each(['nodeId', 'title', 'url', 'sha', 'branch'])('rejects an empty %s', name => {
    expect(() => new PullRequest({ ...validFields, [name]: '' }))
        .toThrow(`PullRequest ${name} must be a non empty string, received `);
});

it.each(['nodeId', 'title', 'url', 'sha', 'branch'])('rejects a non string %s', name => {
    expect(() => new PullRequest({ ...validFields, [name]: undefined }))
        .toThrow(`PullRequest ${name} must be a non empty string, received undefined`);
});

it.each([0, -1, 1.5, '1', undefined])('rejects number %s', number => {
    expect(() => new PullRequest({ ...validFields, number }))
        .toThrow('PullRequest number must be a positive integer');
});

it.each([undefined, 'true', 1])('rejects mergeable %s', mergeable => {
    expect(() => new PullRequest({ ...validFields, mergeable }))
        .toThrow('PullRequest mergeable must be true, false or null');
});

it.each([undefined, 'false', 0, null])('rejects hasAutoMerge %s', hasAutoMerge => {
    expect(() => new PullRequest({ ...validFields, hasAutoMerge }))
        .toThrow('PullRequest hasAutoMerge must be a boolean');
});

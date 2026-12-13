import GitHubSearchQuery from '../src/github-search-query.mjs';

function openPullRequests() {
    return GitHubSearchQuery.ofOpenPullRequests({
        owner: 'octo',
        repo: 'train',
        baseBranch: 'main',
    });
}

it('starts with the open PRs of the base branch', () => {
    expect(openPullRequests().toString()).toBe('repo:octo/train is:pr is:open base:main');
});

it('requires and excludes labels', () => {
    const query = openPullRequests().withLabel('Ready').withoutLabel('Done');

    expect(query.toString()).toBe('repo:octo/train is:pr is:open base:main label:"Ready" -label:"Done"');
});

it('requires a qualifier when it is enabled and excludes it when it is not', () => {
    const query = openPullRequests()
        .withQualifier({ qualifier: 'review:required', enabled: true })
        .withQualifier({ qualifier: 'is:queued', enabled: false });

    expect(query.toString()).toBe('repo:octo/train is:pr is:open base:main review:required -is:queued');
});

it('leaves out what is null', () => {
    const query = openPullRequests()
        .withLabel(null)
        .withoutLabel(null)
        .withQualifier({ qualifier: 'is:queued', enabled: null });

    expect(query.toString()).toBe('repo:octo/train is:pr is:open base:main');
});

it('does not change the earlier query when a qualifier is added', () => {
    const query = openPullRequests();

    query.withLabel('Ready');

    expect(query.toString()).toBe('repo:octo/train is:pr is:open base:main');
});

it('starts with the closed PRs of the base branch', () => {
    const query = GitHubSearchQuery.ofClosedPullRequests({
        owner: 'octo',
        repo: 'train',
        baseBranch: 'main',
    });

    expect(query.toString()).toBe('repo:octo/train is:pr is:closed base:main');
});

it.each([
    ['owner', 'Owner cannot be blank'],
    ['repo', 'Repo cannot be blank'],
    ['baseBranch', 'Base branch cannot be blank'],
])('rejects a blank %s', (name, message) => {
    const fields = { owner: 'octo', repo: 'train', baseBranch: 'main', [name]: '' };

    expect(() => GitHubSearchQuery.ofOpenPullRequests(fields)).toThrow(message);
});

it.each([null, 'qualifier', [''], [1]])('rejects qualifiers %p', qualifiers => {
    expect(() => new GitHubSearchQuery(qualifiers)).toThrow('Qualifiers must be an array of non blank strings');
});

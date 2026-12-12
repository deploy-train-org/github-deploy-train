import {
    enableAutoMergeMutation,
    mergeStateStatusQuery,
    searchPullRequestsQuery,
} from '../src/graphql.mjs';

it('exposes the queries and the mutation', () => {
    expect(searchPullRequestsQuery).toContain('search(');
    expect(mergeStateStatusQuery).toContain('mergeStateStatus');
    expect(enableAutoMergeMutation).toContain('enablePullRequestAutoMerge');
});

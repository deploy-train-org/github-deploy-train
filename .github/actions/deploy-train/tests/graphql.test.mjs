import { enableAutoMergeMutation } from '../src/graphql.mjs';

it('exposes the auto merge mutation', () => {
    expect(enableAutoMergeMutation).toContain('enablePullRequestAutoMerge');
});

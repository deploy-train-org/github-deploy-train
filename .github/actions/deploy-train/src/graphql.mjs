/**
 * Enables auto merge on a PR.
 * @type {string}
 */
export const enableAutoMergeMutation = `
    mutation(
        $pullRequestNodeId: ID!
    ) {
        enablePullRequestAutoMerge(
            input: {
                pullRequestId: $pullRequestNodeId
                mergeMethod: MERGE
            }
        ) {
            clientMutationId
        }
    }
`;

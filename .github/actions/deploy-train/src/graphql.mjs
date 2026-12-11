export const searchPullRequestsQuery = `
    query(
        $search: String!
    ) {
        search(
            query: $search
            type: ISSUE
            first: 100
        ) {
            nodes {
                ... on PullRequest {
                    id
                    number
                    title
                    url
                    headRefName
                    headRefOid
                    autoMergeRequest {
                        enabledAt
                    }
                }
            }
        }
    }
`;

export const mergeStateStatusQuery = `
    query(
        $pullRequestId: ID!
    ) {
        node(
            id: $pullRequestId
        ) {
            ... on PullRequest {
                mergeStateStatus
            }
        }
    }
`;

export const enableAutoMergeMutation = `
    mutation(
        $pullRequestId: ID!
    ) {
        enablePullRequestAutoMerge(
            input: {
                pullRequestId: $pullRequestId
                mergeMethod: MERGE
            }
        ) {
            clientMutationId
        }
    }
`;

export const enqueuePullRequestMutation = `
    mutation(
        $pullRequestId: ID!
    ) {
        enqueuePullRequest(
            input: {
                pullRequestId: $pullRequestId
            }
        ) {
            clientMutationId
        }
    }
`;
